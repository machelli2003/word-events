"""Messages to customers. Each one is saved with what really happened to it: SENT, FAILED or NOT_SET_UP.

To add WhatsApp or SMS, write a function like `send_email` and add it to CHANNELS. Nothing else changes."""
import asyncio
import html
import logging
from datetime import timedelta

import httpx
from pymongo.errors import DuplicateKeyError

from . import booking as core
from .config import config
from .db import db, insert, now

http = httpx.AsyncClient(timeout=20)
running: set[asyncio.Task] = set()

WORDS = {
    "REQUEST_RECEIVED": ("We have your booking request", "Thank you. Reception will review your request and reply. Your date is held until {hold}."),
    "PAYMENT_NEEDED": ("Your date is accepted", "Pay {deposit} by {hold} to confirm your booking."),
    "BOOKING_CONFIRMED": ("Your booking is confirmed", "We look forward to hosting you."),
    "PAYMENT_RECEIVED": ("We received your payment", "We received {amount}. Your balance is {balance}."),
    "BOOKING_CANCELLED": ("Your booking is cancelled", "This booking has been cancelled. {reason}"),
    "PAYMENT_REMINDER": ("A balance is due on your booking", "Your balance is {balance}. Please pay it by {due}."),
    "EVENT_REMINDER": ("Your event is coming up", "We are getting your hall ready. Call us if anything has changed."),
}


async def send_email(message: dict) -> None:
    r = await http.post("https://api.brevo.com/v3/smtp/email", headers={"api-key": config.brevo_api_key}, json={
        "sender": {"email": config.email_from, "name": "The Word Events Centre"}, "to": [{"email": message["to"]}], "subject": message["subject"], "htmlContent": message["body"]})
    r.raise_for_status()


CHANNELS = {"EMAIL": (send_email, lambda: bool(config.brevo_api_key and config.email_from))}


async def notify(kind: str, booking_id: int, key: str | None = None, amount: int = 0) -> None:
    b = await db.bookings.find_one({"_id": booking_id})
    if not b["contactEmail"]:
        return
    hall, rules = await db.halls.find_one({"_id": b["hallId"]}), await core.settings()
    left = core.balance(b, (await core.paid_for([booking_id]))[booking_id])
    subject, text = WORDS[kind]
    text = text.format(
        hold=f"{b['expiresAt']:%d/%m/%Y at %H:%M}" if b.get("expiresAt") else "we reply", deposit=core.cedis(core.deposit_for(b["total"], rules)), amount=core.cedis(amount), balance=core.cedis(left),
        due=f"{b['startsAt'] - timedelta(days=rules['balanceDueDays']):%d/%m/%Y}", reason=b.get("cancelReason") or "")
    facts = f"{b['eventType']} at {hall['name']}, {b['startsAt']:%d/%m/%Y at %H:%M}. Reference {b['reference']}."
    link = f"{config.site_url}/booking/{b['reference']}#{b['accessToken']}"
    body = f"<p>Hello {html.escape(b['contactName'])},</p><p>{html.escape(text)}</p><p>{html.escape(facts)}</p><p><a href=\"{link}\">Open your booking</a></p><p>{html.escape(rules['businessName'])}<br>{html.escape(rules['phone'])}</p>"
    try:
        # `key` makes a reminder unique, so it can never go out twice.
        row = await insert("notifications", {"kind": kind, "channel": "EMAIL", "to": b["contactEmail"], "subject": subject, "body": body, "bookingId": booking_id, "status": "QUEUED", "tries": 0, "error": None, **({"key": key} if key else {})})
    except DuplicateKeyError:
        return
    task = asyncio.create_task(deliver(row["_id"]))
    running.add(task)
    task.add_done_callback(running.discard)


async def deliver(message_id: int) -> None:
    message = await db.notifications.find_one_and_update({"_id": message_id, "status": "QUEUED"}, {"$set": {"status": "SENDING", "triedAt": now()}, "$inc": {"tries": 1}}, return_document=True)
    if not message:
        return
    send, is_ready = CHANNELS[message["channel"]]
    if not is_ready():
        result = {"status": "NOT_SET_UP", "error": None}
    else:
        try:
            await send(message)
            result = {"status": "SENT", "error": None, "sentAt": now()}
        except httpx.HTTPError as error:
            logging.warning("Notification %s was not delivered: %s", message_id, type(error).__name__)
            result = {"status": "QUEUED" if message["tries"] < 3 else "FAILED", "error": f"The email service refused it ({getattr(getattr(error, 'response', None), 'status_code', 'no reply')})"}
    await db.notifications.update_one({"_id": message_id}, {"$set": result})


async def reminders() -> None:
    rules, today = await core.settings(), core.start_of(now().date())
    soon = {"status": "CONFIRMED", "startsAt": {"$gte": now(), "$lt": today + timedelta(days=rules["reminderDays"] + 1)}}
    async for b in db.bookings.find(soon):
        await notify("EVENT_REMINDER", b["_id"], key=f"event:{b['_id']}:{b['startsAt']:%Y-%m-%d}")
    owing = {"status": "CONFIRMED", "startsAt": {"$gte": now(), "$lt": today + timedelta(days=rules["balanceDueDays"] + rules["reminderDays"] + 1)}}
    async for b in db.bookings.find(owing):
        if core.balance(b, (await core.paid_for([b["_id"]]))[b["_id"]]):
            await notify("PAYMENT_REMINDER", b["_id"], key=f"balance:{b['_id']}:{b['startsAt']:%Y-%m-%d}")


async def retry() -> None:
    await db.notifications.update_many({"status": "SENDING", "triedAt": {"$lt": now() - timedelta(minutes=5)}}, {"$set": {"status": "QUEUED"}})
    async for n in db.notifications.find({"status": "QUEUED"}, {"_id": 1}).limit(50):
        await deliver(n["_id"])
