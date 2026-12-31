"""Reservations, payments, the calendar and event preparation."""
import re
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, Query

from .. import booking as core
from .. import paystack
from ..db import change, db, fetch, insert, missing, names, now, out, remove, rows
from ..errors import Problem
from ..notify import notify
from ..schemas import BlockIn, NoteIn, PaymentIn, RefundIn, StaffBooking, Status, StatusChange, TaskIn, TaskPatch
from ..security import ROLES, allow
from .public import receipt_for

router = APIRouter(tags=["Bookings"])


def search_filter(search: str, *fields: str, phone: str) -> dict:
    words, digits = {"$regex": re.escape(search), "$options": "i"}, re.sub(r"^(233|0)", "", re.sub(r"\D", "", search))
    return {"$or": [{f: words} for f in fields] + ([{phone: {"$regex": digits}}] if len(digits) >= 3 else [])}


@router.get("/bookings", dependencies=[Depends(allow("bookings.view"))])
async def list_bookings(search: str = Query("", max_length=80), status: Status | None = None, hallId: int | None = None, start: date | None = Query(None, alias="from"), to: date | None = None, sort: str = "newest", page: int = Query(1, ge=1)):
    await core.release_expired()
    where: dict = {}
    if search.strip():
        where |= search_filter(search.strip(), "reference", "contactName", "contactEmail", "eventType", phone="contactPhone")
    if status:
        where["status"] = status
    if hallId:
        where["hallId"] = hallId
    if start or to:
        where["startsAt"] = {**({"$gte": core.start_of(start)} if start else {}), **({"$lt": core.start_of(to) + core.DAY} if to else {})}
    total, size = await db.bookings.count_documents(where), 20
    order = [("startsAt", 1)] if sort == "event" else [("_id", -1)]
    found = await rows(db.bookings.find(where, {"accessToken": 0, "activities": 0, "notes": 0}).sort(order).skip((page - 1) * size).limit(size))
    return {"total": total, "pages": max(1, -(-total // size)), "rows": await with_money(found)}


async def with_money(found: list[dict]) -> list[dict]:
    halls, paid = await names("halls", [b["hallId"] for b in found]), await core.paid_for([b["id"] for b in found])
    return [{**b, "hall": {"name": halls.get(b["hallId"], "Deleted hall")}, "paid": paid[b["id"]], "balance": core.balance(b, paid[b["id"]])} for b in found]


@router.get("/bookings/{id}", dependencies=[Depends(allow("bookings.view"))])
async def booking(id: int):
    await core.release_expired()
    return await core.detail(id)


@router.post("/bookings", status_code=201)
async def create_booking(form: StaffBooking, user: dict = Depends(allow("bookings.create"))):
    hall = await fetch("halls", form.hallId, "That hall")
    if not hall["active"]:
        raise Problem(422, "That hall is switched off.", hallId="Choose an active hall.")
    services = [s async for s in db.services.find({"_id": {"$in": [s.serviceId for s in form.services if s.serviceId]}})]
    await core.release_expired()
    b = await core.create(form, hall, services, await core.settings(), user)
    return {"id": b["_id"], "reference": b["reference"]}


@router.put("/bookings/{id}")
async def edit_booking(id: int, form: StaffBooking, user: dict = Depends(allow("bookings.manage"))):
    old, hall = await fetch("bookings", id, "That booking"), await fetch("halls", form.hallId, "That hall")
    if old["status"] == "CANCELLED":
        raise Problem(409, "Reopen this booking before editing it.")
    core.check_size(form, hall)
    moved, lines = hall["_id"] != old["hallId"], [s.model_dump() for s in form.services]
    rate = lambda sent, key, own: sent if sent is not None else hall[key] if moved else old[own]
    cost = core.price(rate(form.hallPrice, "venuePrice", "hallPrice"), rate(form.cleaningFee, "cleaningFee", "cleaningFee"), lines)
    paid = (await core.paid_for([id]))[id]
    if cost["total"] < paid:
        raise Problem(422, f"{core.cedis(paid)} has already been received, so the total cannot go below that.")
    ends = form.starts + timedelta(hours=form.durationHours)
    if moved or form.starts != old["startsAt"] or ends != old["endsAt"]:
        await core.claim(hall, form.starts, ends, id, await core.settings())
    changes = [
        moved and f"hall to {hall['name']}", (form.starts, ends) != (old["startsAt"], old["endsAt"]) and f"time to {form.starts:%d/%m/%Y %H:%M}",
        form.guestCount != old["guestCount"] and f"guests to {form.guestCount}", cost["total"] != old["total"] and f"total to {core.cedis(cost['total'])}"]
    await db.bookings.update_one({"_id": id}, {"$set": {
        "hallId": hall["_id"], "contactName": form.fullName, "contactPhone": form.phone, "contactEmail": form.email, "eventType": form.eventType, "guestCount": form.guestCount,
        "startsAt": form.starts, "endsAt": ends, "specialRequests": form.specialRequests, "services": lines, **cost}})
    await core.log(id, "Changed " + ", ".join(c for c in changes if c) if any(changes) else "Booking details edited", user)
    return await core.detail(id)


@router.post("/bookings/{id}/status")
async def change_booking_status(id: int, form: StatusChange, user: dict = Depends(allow("bookings.manage"))):
    b, rules = await fetch("bookings", id, "That booking"), await core.settings()
    if form.status not in core.NEXT[b["status"]]:
        raise Problem(409, f"A {core.LABEL[b['status']].lower()} booking cannot become {core.LABEL[form.status].lower()}.")
    if form.status == "COMPLETED" and b["startsAt"] > now():
        raise Problem(409, "This event has not happened yet.")
    if b["status"] == "PENDING" and form.status != "CANCELLED" and any(s["price"] is None for s in b["services"]):
        raise Problem(409, "Add a price for each quoted extra before you accept. Use Edit details.")
    message, extra = f"Marked {core.LABEL[form.status].lower()}", {}
    if form.status == "CANCELLED":
        message, extra = f"Cancelled: {form.reason}" if form.reason else "Cancelled", {"cancelReason": form.reason}
    if form.status == "AWAITING_PAYMENT":
        extra = {"expiresAt": now() + timedelta(hours=rules["paymentHoldHours"])}
    if b["status"] == "CANCELLED":
        hall = await db.halls.find_one({"_id": b["hallId"]})
        await core.claim(hall, b["startsAt"], b["endsAt"], id, rules)
        message, extra = "Booking reopened as pending", {"cancelReason": None, "extended": False, "expiresAt": now() + timedelta(hours=rules["requestHoldHours"])}
    if not await core.set_status(b, form.status, message, user, **extra):
        raise Problem(409, "Someone else has just changed this booking. Refresh and try again.")
    if form.status == "AWAITING_PAYMENT":
        await paystack.confirm_if_paid(id)
    kind = {"AWAITING_PAYMENT": "PAYMENT_NEEDED", "CONFIRMED": "BOOKING_CONFIRMED", "CANCELLED": "BOOKING_CANCELLED"}.get(form.status)
    if kind and b["status"] != "COMPLETED":
        await notify(kind, id)
    return await core.detail(id)


@router.post("/bookings/{id}/notes", status_code=201)
async def add_note(id: int, form: NoteIn, user: dict = Depends(allow("bookings.create"))):
    await fetch("bookings", id, "That booking")
    note = {**core.activity("", user), "body": form.body, "author": {"name": user["name"]}}
    await db.bookings.update_one({"_id": id}, {"$push": {"notes": note}})
    return await core.detail(id)


# Payments --------------------------------------------------------------------------------

@router.post("/bookings/{id}/payments", status_code=201)
async def record_payment(id: int, form: PaymentIn, user: dict = Depends(allow("payments.record"))):
    b = await fetch("bookings", id, "That booking")
    if b["status"] in ("PENDING", "CANCELLED"):
        raise Problem(409, "Accept this booking before recording a payment.")
    if form.receivedOn > now().date():
        raise Problem(422, "A payment cannot be received in the future.", receivedOn="Choose today or earlier.")
    left = core.balance(b, (await core.paid_for([id]))[id])
    if form.amount > left:
        raise Problem(422, f"Only {core.cedis(left)} is outstanding." if left else "This booking is fully paid.", amount=f"Up to {core.cedis(left)}.")
    when = now() if form.receivedOn == now().date() else core.start_of(form.receivedOn)
    await insert("payments", {"bookingId": id, "amount": form.amount, "method": form.method, "status": "SUCCESS", "reference": form.reference, "note": form.note, "channel": None, "receivedAt": when, "recordedById": user["_id"], "refunds": [], "refundTotal": 0})
    await core.log(id, f"Payment of {core.cedis(form.amount)} recorded", user)
    await notify("PAYMENT_RECEIVED", id, amount=form.amount)
    await paystack.confirm_if_paid(id)
    return await core.detail(id)


@router.post("/bookings/{id}/payments/{payment_id}/refund")
async def refund_payment(id: int, payment_id: int, form: RefundIn, user: dict = Depends(allow("payments.refund"))):
    payment = await db.payments.find_one({"_id": payment_id, "bookingId": id}) or missing("That payment")
    await paystack.refund(payment, form.amount, form.reason, user)
    return await core.detail(id)


@router.post("/bookings/{id}/payments/{payment_id}/check", dependencies=[Depends(allow("payments.record"))])
async def check_payment(id: int, payment_id: int):
    payment = await db.payments.find_one({"_id": payment_id, "bookingId": id, "method": "PAYSTACK"}) or missing("That payment")
    await paystack.settle(payment["reference"])
    await paystack.sync_refunds(payment)
    return await core.detail(id)


@router.get("/bookings/{id}/payments/{payment_id}/receipt", dependencies=[Depends(allow("bookings.view"))])
async def payment_receipt(id: int, payment_id: int):
    return await receipt_for(await fetch("bookings", id, "That booking"), payment_id)


# Calendar --------------------------------------------------------------------------------

@router.get("/calendar", dependencies=[Depends(allow("calendar.view"))])
async def calendar(start: date = Query(alias="from"), to: date = Query()):
    if not timedelta(0) <= to - start <= timedelta(days=70):
        raise Problem(422, "Choose a shorter range.")
    span = {"startsAt": {"$lt": core.start_of(to) + core.DAY}, "endsAt": {"$gt": core.start_of(start)}}
    found = await rows(db.bookings.find({"status": {"$ne": "CANCELLED"}, **span}, {"accessToken": 0, "activities": 0, "notes": 0}).sort("startsAt"))
    blocks = await rows(db.blocks.find(span).sort("startsAt"))
    halls = await names("halls", [x["hallId"] for x in found + blocks])
    return {"bookings": [{**b, "hall": {"name": halls.get(b["hallId"], "Deleted hall")}} for b in found], "blocks": [{**b, "hall": {"name": halls[b["hallId"]]} if b["hallId"] in halls else None} for b in blocks]}


@router.post("/blocks", status_code=201)
async def block_dates(form: BlockIn, user: dict = Depends(allow("calendar.block"))):
    at = lambda day, time: datetime.fromisoformat(f"{day}T{time}:00+00:00")
    starts, ends = at(form.startDate, form.startTime or "00:00"), at(form.endDate, form.endTime) if form.endTime else core.start_of(form.endDate) + core.DAY
    if ends <= starts:
        raise Problem(422, "The end comes before the start.", endDate="Choose a later date or time.")
    row = await insert("blocks", {"hallId": form.hallId, "startsAt": starts, "endsAt": ends, "reason": form.reason, "by": user["name"]})
    # Saved first and checked second: a booking made at the same moment then sees the block, or is seen here.
    clash = await db.bookings.find_one({"status": {"$ne": "CANCELLED"}, "startsAt": {"$lt": ends}, "endsAt": {"$gt": starts}, **({"hallId": form.hallId} if form.hallId else {})})
    if clash:
        await remove("blocks", row["_id"], "That block")
        raise Problem(409, f"Booking {clash['reference']} is on {clash['startsAt']:%d/%m/%Y}. Move or cancel it first.")
    return out(row)


@router.delete("/blocks/{id}", dependencies=[Depends(allow("calendar.block"))])
async def reopen_dates(id: int):
    await remove("blocks", id, "That block")
    return {"ok": True}


# Event preparation -----------------------------------------------------------------------

@router.get("/operations")
async def operations(user: dict = Depends(allow("operations.view"))):
    """Managers see every coming event. Staff see only events with a job for them, without prices or phone numbers."""
    manager = "operations.manage" in ROLES[user["role"]]
    where = {"status": {"$in": ["CONFIRMED", "COMPLETED"]}, "endsAt": {"$gt": core.start_of(now().date()) - core.DAY}, "startsAt": {"$lt": now() + timedelta(days=60)}}
    if not manager:
        where["_id"] = {"$in": await db.tasks.distinct("bookingId", {"assigneeId": user["_id"]})}
    shown = ["reference", "eventType", "contactName", "hallId", "startsAt", "endsAt", "guestCount", "status", "specialRequests", "services", *(["contactPhone", "notes"] if manager else [])]
    events = await rows(db.bookings.find(where, shown).sort("startsAt"))
    tasks = await rows(db.tasks.find({"bookingId": {"$in": [e["id"] for e in events]}, **({} if manager else {"assigneeId": user["_id"]})}).sort("_id"))
    halls, people = await names("halls", [e["hallId"] for e in events]), await names("users", [t["assigneeId"] for t in tasks])
    for e in events:
        e["services"] = [s["name"] for s in e["services"]]
        e["hall"] = {"name": halls.get(e["hallId"], "Deleted hall")}
        e["tasks"] = [{**t, "assignee": people.get(t["assigneeId"])} for t in tasks if t["bookingId"] == e["id"]]
    team = await rows(db.users.find({"active": True}, ["name"]).sort("name")) if manager else []
    return {"events": events, "team": team}


@router.post("/operations/{booking_id}/tasks", status_code=201, dependencies=[Depends(allow("operations.manage"))])
async def add_task(booking_id: int, form: TaskIn):
    await fetch("bookings", booking_id, "That event")
    return out(await insert("tasks", {"bookingId": booking_id, **form.model_dump(), "done": False, "doneBy": None}))


@router.patch("/tasks/{id}")
async def update_task(id: int, form: TaskPatch, user: dict = Depends(allow("operations.view"))):
    task, sent = await fetch("tasks", id, "That job"), form.model_dump(exclude_unset=True)
    if "operations.manage" not in ROLES[user["role"]] and (task["assigneeId"] != user["_id"] or set(sent) != {"done"}):
        raise Problem(403, "You can only tick off jobs given to you.")
    if "done" in sent:
        sent |= {"doneBy": user["name"] if sent["done"] else None, "doneAt": now() if sent["done"] else None}
    return out(await change("tasks", id, sent, "That job"))


@router.delete("/tasks/{id}", dependencies=[Depends(allow("operations.manage"))])
async def delete_task(id: int):
    await remove("tasks", id, "That job")
    return {"ok": True}
