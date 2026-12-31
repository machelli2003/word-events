"""Everything a visitor can do without signing in."""
from datetime import date, timedelta
from html import escape

from fastapi import APIRouter, BackgroundTasks, Header, Query, Request, Response

from .. import booking as core
from .. import files, paystack
from ..config import config
from ..db import db, insert, missing, out, rows
from ..errors import Problem
from ..notify import notify
from ..schemas import EnquiryIn, FindBooking, Month, PayNow, PublicBooking, Reference
from ..security import ip_of, limit

router = APIRouter(prefix="/public", tags=["Website"])
PRIVATE = ("requestHoldHours", "paymentHoldHours", "checklist", "reminderDays", "setupHours", "cleanupHours", "paymentInstructions", "id")


async def open_hall(**where) -> dict:
    return await db.halls.find_one({**where, "active": True}) or missing("That hall")


@router.get("/site")
async def site():
    business = {k: v for k, v in out(await core.settings()).items() if k not in PRIVATE}
    return {
        "business": {**business, "onlinePayment": paystack.ready()},
        "halls": await rows(db.halls.find({"active": True}).sort("sortOrder")),
        "services": await rows(db.services.find({"active": True}).sort([("sortOrder", 1), ("_id", 1)])),
        "gallery": await rows(db.gallery.find({"published": True}).sort([("sortOrder", 1), ("_id", 1)])),
        "testimonials": await rows(db.testimonials.find({"published": True}).sort("_id", -1)),
    }


@router.get("/halls/{slug}/availability")
async def availability(slug: str, month: Month):
    await core.release_expired()
    hall, first = await open_hall(slug=slug), date.fromisoformat(f"{month}-01")
    days = [first + timedelta(days=i) for i in range(31) if (first + timedelta(days=i)).month == first.month]
    found = await core.open_starts(hall["_id"], days, 1, await core.settings())
    return {"days": [{"date": d, "status": x["status"]} for d, x in found.items()]}


@router.get("/halls/{slug}/times")
async def times(slug: str, date: date, hours: int = Query(ge=1, le=24)):
    hall = await open_hall(slug=slug)
    found = await core.open_starts(hall["_id"], [date], hours, await core.settings())
    return {"times": [{"time": f"{h:02}:00", "free": h in found[date]["free"]} for h in range(24)]}


@router.post("/bookings", status_code=201)
async def book(form: PublicBooking, request: Request):
    await limit(f"book:{ip_of(request)}", 10, 60)
    rules, today = await core.settings(), core.now().date()
    if form.eventDate < today + timedelta(days=rules["minNoticeDays"]) or form.starts <= core.now():
        raise Problem(422, "That date is too soon to book online. Call us and we will try to help.", eventDate="Too soon to book online.")
    if form.eventDate > core.months_after(today, rules["maxAdvanceMonths"]):
        raise Problem(422, f"Bookings open {rules['maxAdvanceMonths']} months ahead.", eventDate="Too far ahead.")
    hall, wanted = await open_hall(_id=form.hallId), set(form.serviceIds)
    services = [s async for s in db.services.find({"_id": {"$in": list(wanted)}, "active": True})]
    if len(services) != len(wanted):
        raise Problem(422, "One of the extras is no longer offered. Review your selection.", serviceIds="Review your selection.")
    await core.release_expired()
    b = await core.create(form, hall, services, rules)
    await notify("PAYMENT_NEEDED" if b["status"] == "AWAITING_PAYMENT" else "REQUEST_RECEIVED", b["_id"])
    return {"reference": b["reference"], "token": b["accessToken"]}


@router.post("/bookings/find")
async def find_booking(form: FindBooking, request: Request):
    await limit(f"find:{ip_of(request)}", 15, 15)
    b = await db.bookings.find_one({"reference": form.reference.upper(), "contactPhone": form.phone})
    if not b:
        raise Problem(404, "No booking matches that reference and phone number. Check both and try again.")
    return {"reference": b["reference"], "token": b["accessToken"]}


async def own_booking(reference: str, token: str) -> dict:
    return await db.bookings.find_one({"reference": reference, "accessToken": token or "-"}) or missing("That booking")


@router.get("/bookings/{reference}")
async def my_booking(reference: str, x_booking_token: str = Header("")):
    await core.release_expired()
    b, rules = await own_booking(reference, x_booking_token), await core.settings()
    hall = await db.halls.find_one({"_id": b["hallId"]})
    payments = await rows(db.payments.find({"bookingId": b["_id"], "status": "SUCCESS"}).sort("receivedAt", 1))
    paid = sum(core.net(p) for p in payments)
    shown = ("reference", "status", "eventType", "guestCount", "startsAt", "endsAt", "specialRequests", "cancelReason", "contactName", "contactPhone", "contactEmail", "hallPrice", "cleaningFee", "total", "services", "expiresAt")
    waiting = b["status"] in ("AWAITING_PAYMENT", "CONFIRMED")
    return {
        **{k: b[k] for k in shown},
        "hall": {"name": hall["name"], "slug": hall["slug"], "photo": next(iter(hall["photos"]), None)},
        "payments": [{"id": p["id"], "amount": p["amount"], "method": p["method"], "receivedAt": p["receivedAt"], "refunded": p["amount"] - core.net(p)} for p in payments],
        "paid": paid, "balance": core.balance(b, paid), "options": paystack.options(b, paid, rules) if paystack.ready() else {},
        "deposit": max(0, core.deposit_for(b["total"], rules) - paid), "balanceDue": b["startsAt"] - timedelta(days=rules["balanceDueDays"]),
        "paymentInstructions": rules["paymentInstructions"] if waiting else None,
    }


@router.post("/bookings/{reference}/pay")
async def pay(reference: str, form: PayNow, request: Request, x_booking_token: str = Header("")):
    await limit(f"pay:{ip_of(request)}", 20, 60)
    await core.release_expired()
    return {"url": await paystack.start(await own_booking(reference, x_booking_token), form.kind)}


@router.get("/bookings/{reference}/receipts/{payment_id}")
async def my_receipt(reference: str, payment_id: int, x_booking_token: str = Header("")):
    b = await own_booking(reference, x_booking_token)
    return await receipt_for(b, payment_id)


async def receipt_for(b: dict, payment_id: int) -> Response:
    p = await db.payments.find_one({"_id": payment_id, "bookingId": b["_id"], "status": "SUCCESS"}) or missing("That receipt")
    hall, paid = await db.halls.find_one({"_id": b["hallId"]}), (await core.paid_for([b["_id"]]))[b["_id"]]
    return Response(files.receipt(p, b, hall["name"], await core.settings(), paid), media_type="application/pdf")


@router.post("/payments/verify")
async def verify_payment(form: Reference, request: Request):
    """Called when the customer comes back from Paystack. The answer comes from Paystack, never from the address bar."""
    await limit(f"verify:{ip_of(request)}", 60, 15)
    return {"status": await paystack.settle(form.reference)}


@router.post("/payments/webhook", include_in_schema=False)
async def webhook(request: Request, later: BackgroundTasks, x_paystack_signature: str = Header("")):
    body = await request.body()
    if not paystack.signature_ok(body, x_paystack_signature):
        raise Problem(401, "Bad signature.")
    event = await request.json()
    kind, data = event.get("event", ""), event.get("data", {})
    # The message is only a nudge: the amount and status are always read back from Paystack.
    if kind.startswith("charge."):
        payment = await db.payments.find_one({"reference": data.get("reference"), "method": "PAYSTACK"})
        if payment:
            await paystack.settle(payment["reference"])
    elif kind.startswith("refund."):
        payment = await db.payments.find_one({"reference": data.get("transaction_reference"), "method": "PAYSTACK"})
        if payment:
            await paystack.sync_refunds(payment)
    return {"ok": True}


@router.post("/enquiries", status_code=201)
async def enquire(form: EnquiryIn, request: Request):
    await limit(f"enquiry:{ip_of(request)}", 5, 60)
    await insert("enquiries", {**form.model_dump(), "status": "NEW"})
    return {"ok": True}


@router.get("/sitemap.xml")
async def sitemap():
    pages = ["", "/halls", "/events", "/facilities", "/gallery", "/about", "/contact", "/book", "/privacy", "/terms"]
    pages += [f"/halls/{h['slug']}" async for h in db.halls.find({"active": True})]
    urls = "".join(f"<url><loc>{escape(config.site_url + p)}</loc></url>" for p in pages)
    return Response(f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>', media_type="application/xml")
