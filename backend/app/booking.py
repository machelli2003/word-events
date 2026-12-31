"""Availability, holds and what a booking costs. Every route that books a hall goes through `claim`."""
import secrets
from datetime import UTC, date, datetime, timedelta

from pymongo.errors import BulkWriteError, DuplicateKeyError

from .db import db, insert, missing, names, next_id, now, out, rows
from .errors import Problem

HALF_HOUR = timedelta(minutes=30)
DAY = timedelta(days=1)
LABEL = {"PENDING": "Pending", "AWAITING_PAYMENT": "Awaiting payment", "CONFIRMED": "Confirmed", "CANCELLED": "Cancelled", "COMPLETED": "Completed"}
NEXT = {
    "PENDING": ["AWAITING_PAYMENT", "CONFIRMED", "CANCELLED"],
    "AWAITING_PAYMENT": ["CONFIRMED", "CANCELLED"],
    "CONFIRMED": ["COMPLETED", "CANCELLED"],
    "COMPLETED": ["CONFIRMED"],
    "CANCELLED": ["PENDING"],
}
OWING = ["AWAITING_PAYMENT", "CONFIRMED", "COMPLETED"]


def cedis(pesewas: int) -> str:
    return f"GH₵{pesewas / 100:,.2f}"


def start_of(day: date) -> datetime:
    # Ghana is on GMT all year, so UTC is the time on the wall in Accra.
    return datetime(day.year, day.month, day.day, tzinfo=UTC)


async def settings() -> dict:
    return await db.settings.find_one({"_id": "site"})


# Availability ----------------------------------------------------------------------------

def half_hours(starts: datetime, ends: datetime, rules: dict) -> list[datetime]:
    """The half hours an event occupies, with time to set up before and clean after."""
    at, last = starts - timedelta(hours=rules["setupHours"]), ends + timedelta(hours=rules["cleanupHours"])
    return [at + HALF_HOUR * i for i in range(int((last - at) / HALF_HOUR))]


async def find_block(hall_id: int, starts: datetime, ends: datetime) -> dict | None:
    return await db.blocks.find_one({"hallId": {"$in": [hall_id, None]}, "startsAt": {"$lt": ends}, "endsAt": {"$gt": starts}})


async def claim(hall: dict, starts: datetime, ends: datetime, booking_id: int, rules: dict, *, public: bool = False) -> None:
    """Reserves the hall or raises 409. Two people can ask at the same instant: only one gets each half hour,
    because it is one row with a unique _id. Moving a booking keeps the half hours it already holds."""
    held = {s["_id"] async for s in db.slots.find({"bookingId": booking_id}, {"_id": 1})}
    wanted = {f"{hall['_id']}|{t:%Y-%m-%dT%H:%M}": t for t in half_hours(starts, ends, rules)}
    fresh = [k for k in wanted if k not in held]
    day = f"{starts:%Y-%m-%d}"

    async def refuse(message: str, field: str):
        await db.slots.delete_many({"_id": {"$in": fresh}, "bookingId": booking_id})
        raise Problem(409, message, eventDate=field)

    try:
        if fresh:
            await db.slots.insert_many([{"_id": k, "hallId": hall["_id"], "at": wanted[k], "date": day, "bookingId": booking_id, "madeAt": now()} for k in fresh])
    except (BulkWriteError, DuplicateKeyError):
        await refuse(f"{hall['name']} is already booked then. Choose another date or time.", "Already booked.")
    # Checked after reserving, so a block or booking made at the same moment is always seen by one side.
    if await find_block(hall["_id"], starts, ends):
        await refuse(f"{hall['name']} is closed then. Choose another date.", "Closed on this date.")
    if public and rules["oneEventPerDay"] and await db.slots.find_one({"hallId": hall["_id"], "date": day, "bookingId": {"$ne": booking_id}}):
        await refuse(f"{hall['name']} already has an event that day. Choose another date.", "Already booked.")
    await db.slots.delete_many({"bookingId": booking_id, "_id": {"$nin": list(wanted)}})
    await db.slots.update_many({"bookingId": booking_id}, {"$set": {"date": day}})


async def free(booking_id: int) -> None:
    await db.slots.delete_many({"bookingId": booking_id})


async def open_starts(hall_id: int, days: list[date], hours: int, rules: dict) -> dict[date, dict]:
    """For each day: its status, and which hours an event of this length could start."""
    first, last = start_of(days[0]), start_of(days[-1]) + 3 * DAY
    slots = [s async for s in db.slots.find({"hallId": hall_id, "at": {"$gte": first - 2 * DAY, "$lt": last}}, {"at": 1, "date": 1})]
    taken, busy_days = {s["at"] for s in slots}, {s["date"] for s in slots}
    blocks = [b async for b in db.blocks.find({"hallId": {"$in": [hall_id, None]}, "startsAt": {"$lt": last}, "endsAt": {"$gt": first}})]
    today = now().date()
    result = {}
    for day in days:
        if not today + timedelta(days=rules["minNoticeDays"]) <= day <= months_after(today, rules["maxAdvanceMonths"]):
            result[day] = {"status": "closed", "free": set()}
            continue
        blocked, open_at = False, set()
        full = rules["oneEventPerDay"] and str(day) in busy_days
        for hour in range(24):
            starts = start_of(day) + timedelta(hours=hour)
            ends = starts + timedelta(hours=hours)
            if any(b["startsAt"] < ends and b["endsAt"] > starts for b in blocks):
                blocked = True
            elif not full and starts > now() and taken.isdisjoint(half_hours(starts, ends, rules)):
                open_at.add(hour)
        result[day] = {"status": "available" if open_at else "blocked" if blocked and not full else "booked", "free": open_at}
    return result


def months_after(day: date, months: int) -> date:
    year, month = divmod(day.year * 12 + day.month - 1 + months, 12)
    return date(year, month + 1, min(day.day, 28))


# Price -----------------------------------------------------------------------------------

def price(hall_price: int, cleaning: int, services: list[dict]) -> dict:
    extras = sum(s["price"] or 0 for s in services)
    return {"hallPrice": hall_price, "cleaningFee": cleaning, "servicesTotal": extras, "total": hall_price + cleaning + extras}


def net(payment: dict) -> int:
    """What a payment is worth now: nothing until it succeeds, and less whatever was refunded."""
    if payment["status"] != "SUCCESS":
        return 0
    return payment["amount"] - sum(r["amount"] for r in payment["refunds"] if r["status"] == "PROCESSED")


async def paid_for(ids: list[int]) -> dict[int, int]:
    paid = dict.fromkeys(ids, 0)
    async for p in db.payments.find({"bookingId": {"$in": ids}}):
        paid[p["bookingId"]] += net(p)
    return paid


def balance(booking: dict, paid: int) -> int:
    return max(0, booking["total"] - paid) if booking["status"] in OWING else 0


def deposit_for(total: int, rules: dict) -> int:
    """The least that confirms a booking under the owner's payment rules."""
    if not rules["allowDeposit"]:
        return total
    if rules["depositType"] == "AMOUNT":
        return min(total, rules["depositAmount"])
    return -(-total * rules["depositPercent"] // 100)


# Changes ---------------------------------------------------------------------------------

def activity(message: str, user: dict | None = None) -> dict:
    return {"id": secrets.token_hex(6), "message": message, "createdAt": now(), "user": user and {"name": user["name"]}}


async def log(booking_id: int, message: str, user: dict | None = None) -> None:
    await db.bookings.update_one({"_id": booking_id}, {"$push": {"activities": activity(message, user)}, "$set": {"updatedAt": now()}})


async def customer_for(form) -> int:
    """One customer per phone number. A public form never changes a record that already exists."""
    found = await db.customers.find_one({"phone": form.phone})
    if found:
        return found["_id"]
    try:
        return (await insert("customers", {"fullName": form.fullName, "phone": form.phone, "email": form.email, "notes": None}))["_id"]
    except DuplicateKeyError:
        return (await db.customers.find_one({"phone": form.phone}))["_id"]


async def create(form, hall: dict, services: list[dict], rules: dict, user: dict | None = None) -> dict:
    """Prices come from the hall and service records. Anything the browser sends about money is ignored."""
    check_size(form, hall)
    booking_id, starts = await next_id("bookings"), form.starts
    ends = starts + timedelta(hours=form.durationHours)
    await claim(hall, starts, ends, booking_id, rules, public=user is None)
    lines = [{"serviceId": s["_id"], "name": s["name"], "price": s["price"]} for s in services]
    accepted = user is None and not rules["requireApproval"] and all(s["price"] is not None for s in lines)
    hold = timedelta(hours=rules["paymentHoldHours" if accepted else "requestHoldHours"])
    try:
        booking = {
            "_id": booking_id, "reference": new_reference(), "accessToken": secrets.token_urlsafe(24), "hallId": hall["_id"], "customerId": await customer_for(form),
            "contactName": form.fullName, "contactPhone": form.phone, "contactEmail": form.email, "eventType": form.eventType, "guestCount": form.guestCount,
            "startsAt": starts, "endsAt": ends, "specialRequests": form.specialRequests, "services": lines, **price(hall["venuePrice"], hall["cleaningFee"], lines),
            "status": "AWAITING_PAYMENT" if accepted else "PENDING", "expiresAt": now() + hold, "source": "STAFF" if user else "WEBSITE", "cancelReason": None, "notes": [],
            "activities": [activity("Booking created by staff" if user else "Booking request sent from the website", user)], "createdAt": now(), "updatedAt": now(),
        }
        await db.bookings.insert_one(booking)
    except Exception:
        await free(booking_id)
        raise
    return booking


def new_reference() -> str:
    return "TWE-" + "".join(secrets.choice("23456789ABCDEFGHJKLMNPQRSTUVWXYZ") for _ in range(7))


def check_size(form, hall: dict) -> None:
    if form.guestCount > hall["capacityMax"]:
        raise Problem(422, f"{hall['name']} holds up to {hall['capacityMax']} guests.", guestCount=f"Up to {hall['capacityMax']} guests.")


async def set_status(booking: dict, status: str, message: str, user: dict | None = None, **extra) -> dict | None:
    """Moves a booking on, but only if nobody else has moved it first. Returns None if they have."""
    done = await db.bookings.find_one_and_update(
        {"_id": booking["_id"], "status": booking["status"]},
        {"$set": {"status": status, "expiresAt": None, "updatedAt": now(), **extra}, "$push": {"activities": activity(message, user)}}, return_document=True)
    if done and status == "CANCELLED":
        await free(booking["_id"])
    if done and status == "CONFIRMED" and not await db.tasks.find_one({"bookingId": booking["_id"]}):
        for title in (await settings())["checklist"]:
            await insert("tasks", {"bookingId": booking["_id"], "title": title, "assigneeId": None, "done": False, "doneBy": None})
    return done


async def release_expired() -> list[dict]:
    """Cancels requests nobody answered and accepted bookings nobody paid for, so the dates open again."""
    released = []
    async for b in db.bookings.find({"expiresAt": {"$lt": now()}, "status": {"$in": ["PENDING", "AWAITING_PAYMENT"]}}):
        reason = "The hold ran out before " + ("the request was answered" if b["status"] == "PENDING" else "a payment was made")
        if done := await set_status(b, "CANCELLED", reason, cancelReason=reason):
            released.append(done)
    return released


async def sweep_slots() -> None:
    """Frees half hours left behind if the server stopped in the middle of a change."""
    async for booking_id in await db.slots.aggregate([{"$match": {"madeAt": {"$lt": now() - timedelta(minutes=5)}}}, {"$group": {"_id": "$bookingId"}}]):
        if not await db.bookings.find_one({"_id": booking_id["_id"], "status": {"$ne": "CANCELLED"}}):
            await db.slots.delete_many({"bookingId": booking_id["_id"], "madeAt": {"$lt": now() - timedelta(minutes=5)}})


async def detail(booking_id: int) -> dict:
    """Everything the admin shows about one booking."""
    b = await db.bookings.find_one({"_id": booking_id}, {"accessToken": 0}) or missing("That booking")
    payments = await rows(db.payments.find({"bookingId": booking_id}).sort("_id", -1))
    staff = await names("users", [p["recordedById"] for p in payments])
    for p in payments:
        p["recordedBy"] = {"name": staff[p["recordedById"]]} if p["recordedById"] in staff else None
        p["net"] = net(p)
    paid = sum(p["net"] for p in payments)
    b["activities"].reverse()
    b["notes"].reverse()
    return {**out(b), "hall": out(await db.halls.find_one({"_id": b["hallId"]})), "payments": payments, "paid": paid, "balance": balance(b, paid), "nextStatuses": NEXT[b["status"]]}
