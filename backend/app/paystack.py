"""Paystack. A payment only counts after Paystack itself says so: the browser's word is never used."""
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta

import httpx
from pymongo import ReturnDocument

from . import booking as core
from .config import config
from .db import db, insert, now
from .errors import Problem
from .notify import notify

http = httpx.AsyncClient(timeout=20)


def ready() -> bool:
    return bool(config.paystack_secret_key)


async def call(method: str, path: str, **kwargs) -> dict:
    if not ready():
        raise Problem(503, "Online payment is not set up yet. Call reception to pay.")
    try:
        r = await http.request(method, config.paystack_url + path, headers={"Authorization": f"Bearer {config.paystack_secret_key}"}, **kwargs)
        body = r.json()
    except (httpx.HTTPError, ValueError):
        raise Problem(502, "Paystack did not answer. Try again in a minute.")
    if r.is_error or not body.get("status"):
        raise Problem(502, f"Paystack could not do that: {body.get('message', 'no reason given')}")
    return body["data"]


async def start(booking: dict, kind: str) -> str:
    """Opens a Paystack payment and returns the page to send the customer to."""
    rules = await core.settings()
    paid = (await core.paid_for([booking["_id"]]))[booking["_id"]]
    choices = options(booking, paid, rules)
    if kind not in choices:
        raise Problem(409, "That payment is not available for this booking.")
    email = booking["contactEmail"] or rules["email"]
    if not email:
        raise Problem(422, "This booking has no email address. Call reception to add one.")
    reference = f"{booking['reference']}-{secrets.token_hex(5)}"
    payment = {"bookingId": booking["_id"], "amount": choices[kind], "method": "PAYSTACK", "status": "PENDING", "reference": reference, "channel": None, "note": None, "receivedAt": None, "recordedById": None, "refunds": [], "refundTotal": 0}
    await insert("payments", payment)
    data = await call("POST", "/transaction/initialize", json={"email": email, "amount": choices[kind], "currency": "GHS", "reference": reference, "callback_url": f"{config.site_url}/booking/{booking['reference']}"})
    # Someone at the checkout should not lose the date, so the hold gets one extension.
    await db.bookings.update_one({"_id": booking["_id"], "status": "AWAITING_PAYMENT", "extended": {"$ne": True}, "expiresAt": {"$lt": now() + timedelta(minutes=30)}}, {"$set": {"expiresAt": now() + timedelta(minutes=30), "extended": True}})
    return data["authorization_url"]


def options(booking: dict, paid: int, rules: dict) -> dict[str, int]:
    """What the customer may pay now under the owner's rules."""
    left = core.balance(booking, paid)
    if not left or booking["status"] == "COMPLETED" and paid >= booking["total"]:
        return {}
    first = core.deposit_for(booking["total"], rules) - paid
    choices = {"DEPOSIT": first} if rules["allowDeposit"] and 0 < first < left else {}
    if rules["allowFull"] or not choices:
        choices["FULL"] = left
    return choices


async def settle(reference: str) -> str:
    """Asks Paystack about one payment and records the answer. Safe to call any number of times."""
    payment = await db.payments.find_one({"reference": reference, "method": "PAYSTACK"})
    if not payment:
        raise Problem(404, "That payment was not found.")
    if payment["status"] == "PENDING":
        data = await call("GET", f"/transaction/verify/{reference}")
        status = {"success": "SUCCESS", "failed": "FAILED", "abandoned": "CANCELLED", "reversed": "FAILED"}.get(data["status"], "PENDING")
        # "Abandoned" is also what Paystack says before the customer has finished, so give it a day.
        if status == "CANCELLED" and payment["createdAt"] > now() - timedelta(days=1):
            status = "PENDING"
        if status == "SUCCESS" and (data["amount"] != payment["amount"] or data["currency"] != "GHS" or data["reference"] != reference):
            await db.payments.update_one({"_id": payment["_id"]}, {"$set": {"status": "FAILED", "note": f"Amount did not match: Paystack reported {data['currency']} {data['amount'] / 100:.2f}"}})
            await core.log(payment["bookingId"], f"Payment {reference} did not match what was asked for. Check it on Paystack.")
            return "FAILED"
        if status == "PENDING":
            return status
        when = datetime.fromisoformat(data["paid_at"]) if data.get("paid_at") else now()
        done = await db.payments.find_one_and_update(
            {"_id": payment["_id"], "status": "PENDING"},
            {"$set": {"status": status, "channel": data.get("channel"), "receivedAt": when if status == "SUCCESS" else None, "note": None if status == "SUCCESS" else data.get("gateway_response")}}, return_document=ReturnDocument.AFTER)
        # Only the call that made the change writes to the history, so a repeated webhook adds nothing.
        if done:
            words = {"SUCCESS": "received", "FAILED": "failed", "CANCELLED": "was not finished"}[status]
            await core.log(payment["bookingId"], f"Online payment of {core.cedis(payment['amount'])} {words}")
            if status == "SUCCESS":
                await notify("PAYMENT_RECEIVED", payment["bookingId"], amount=payment["amount"])
        payment["status"] = status if done else (await db.payments.find_one({"_id": payment["_id"]}))["status"]
    if payment["status"] == "SUCCESS":
        await confirm_if_paid(payment["bookingId"])
    return payment["status"]


async def confirm_if_paid(booking_id: int) -> None:
    """Confirms a booking once enough has been received. Runs after every payment, however it was made."""
    b, rules = await db.bookings.find_one({"_id": booking_id}), await core.settings()
    paid = (await core.paid_for([booking_id]))[booking_id]
    if b["status"] == "AWAITING_PAYMENT" and paid >= core.deposit_for(b["total"], rules):
        if await core.set_status(b, "CONFIRMED", "Confirmed: the required payment was received"):
            await notify("BOOKING_CONFIRMED", booking_id)
    elif b["status"] == "CANCELLED" and paid and not b.get("paidLate"):
        await db.bookings.update_one({"_id": booking_id}, {"$set": {"paidLate": True}})
        await core.log(booking_id, f"{core.cedis(paid)} was paid after this booking was cancelled. Reopen it if the hall is free, or refund the customer.")


def signature_ok(body: bytes, signature: str) -> bool:
    return ready() and hmac.compare_digest(hmac.new(config.paystack_secret_key.encode(), body, hashlib.sha512).hexdigest(), signature)


async def refund(payment: dict, amount: int, reason: str, user: dict) -> None:
    online = payment["method"] == "PAYSTACK"
    item = {"id": secrets.token_hex(6), "amount": amount, "reason": reason, "status": "PENDING" if online else "PROCESSED", "providerId": None, "by": user["name"], "at": now()}
    # The check and the change are one step, so two refunds at once can never exceed the payment.
    ok = await db.payments.update_one(
        {"_id": payment["_id"], "status": "SUCCESS", "$expr": {"$lte": [{"$add": ["$refundTotal", amount]}, "$amount"]}}, {"$inc": {"refundTotal": amount}, "$push": {"refunds": item}})
    if not ok.modified_count:
        raise Problem(422, "That is more than is left on this payment.", amount="Too much.")
    if online:
        try:
            data = await call("POST", "/refund", json={"transaction": payment["reference"], "amount": amount, "merchant_note": reason})
        except Problem as problem:
            await finish_refund(payment, item, "FAILED")
            raise problem
        await db.payments.update_one({"_id": payment["_id"], "refunds.id": item["id"]}, {"$set": {"refunds.$.providerId": data["id"]}})
        await sync_refunds(await db.payments.find_one({"_id": payment["_id"]}))
    await core.log(payment["bookingId"], f"Refund of {core.cedis(amount)} {'sent to Paystack' if online else 'recorded'}: {reason}", user)


async def finish_refund(payment: dict, item: dict, status: str) -> None:
    done = await db.payments.update_one(
        {"_id": payment["_id"], "refunds": {"$elemMatch": {"id": item["id"], "status": "PENDING"}}},
        {"$set": {"refunds.$.status": status, "refunds.$.at": now()}, **({"$inc": {"refundTotal": -item["amount"]}} if status == "FAILED" else {})})
    if done.modified_count and status == "FAILED":
        await core.log(payment["bookingId"], f"Refund of {core.cedis(item['amount'])} failed at Paystack")


async def sync_refunds(payment: dict) -> None:
    """Asks Paystack how each unfinished refund is going."""
    for item in payment["refunds"]:
        if item["status"] == "PENDING" and item["providerId"]:
            status = {"processed": "PROCESSED", "failed": "FAILED"}.get((await call("GET", f"/refund/{item['providerId']}"))["status"])
            if status:
                await finish_refund(payment, item, status)


async def catch_up() -> None:
    """Finishes payments and refunds whose webhook never arrived."""
    if not ready():
        return
    async for p in db.payments.find({"method": "PAYSTACK", "$or": [{"status": "PENDING", "createdAt": {"$lt": now() - timedelta(minutes=5)}}, {"refunds.status": "PENDING"}]}).limit(50):
        try:
            await settle(p["reference"]) if p["status"] == "PENDING" else await sync_refunds(p)
        except Problem:
            continue
