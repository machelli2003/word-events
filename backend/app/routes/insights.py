"""The dashboard, income and expenses, and reports. Every figure is worked out from saved records."""
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile

from .. import booking as core
from .. import files, media
from ..db import change, db, fetch, insert, names, now, out, remove, rows
from ..errors import Problem
from ..schemas import EXPENSE_METHODS, ExpenseCategory, SomeMoney, text
from ..security import ROLES, allow

router = APIRouter(tags=["Money and reports"])
OK = {"ok": True}
METHOD = {"PAYSTACK": "Paystack", "CASH": "Cash", "MOBILE_MONEY": "Mobile money", "BANK_TRANSFER": "Bank transfer", "CARD": "Card"}


async def money_in(start, end) -> list[dict]:
    """Money that came in or went back between two dates: each payment on the day received, each refund on the day it left."""
    entries = []
    async for p in db.payments.find({"status": "SUCCESS", "$or": [{"receivedAt": {"$gte": start, "$lt": end}}, {"refunds.at": {"$gte": start, "$lt": end}}]}):
        base = {"id": p["_id"], "bookingId": p["bookingId"], "method": p["method"], "reference": p["reference"]}
        if start <= p["receivedAt"] < end:
            entries.append({**base, "at": p["receivedAt"], "amount": p["amount"], "refund": False})
        entries += [{**base, "id": f"{p['_id']}-{r['id']}", "at": r["at"], "amount": -r["amount"], "refund": True} for r in p["refunds"] if r["status"] == "PROCESSED" and start <= r["at"] < end]
    return sorted(entries, key=lambda e: e["at"], reverse=True)


def month_start(day: date, offset: int = 0) -> date:
    year, month = divmod(day.year * 12 + day.month - 1 + offset, 12)
    return date(year, month + 1, 1)


async def bookings_between(start, end, **where) -> list[dict]:
    return [b async for b in db.bookings.find({"startsAt": {"$gte": start, "$lt": end}, **where}, {"activities": 0, "notes": 0, "accessToken": 0}).sort("startsAt")]


# Dashboard -------------------------------------------------------------------------------

@router.get("/dashboard")
async def dashboard(user: dict = Depends(allow("dashboard.view"))):
    await core.release_expired()
    today, first = core.start_of(now().date()), month_start(now().date())
    m0, m1 = core.start_of(first), core.start_of(month_start(first, 1))
    brief = ["reference", "contactName", "eventType", "startsAt", "endsAt", "guestCount", "status", "hallId"]
    counts = {c["_id"]: c["n"] async for c in await db.bookings.aggregate([{"$group": {"_id": "$status", "n": {"$sum": 1}}}])}
    todays = await rows(db.bookings.find({"status": {"$in": ["CONFIRMED", "COMPLETED"]}, "startsAt": {"$lt": today + core.DAY}, "endsAt": {"$gt": today}}, brief).sort("startsAt"))
    upcoming = await rows(db.bookings.find({"status": {"$in": ["PENDING", "AWAITING_PAYMENT", "CONFIRMED"]}, "startsAt": {"$gte": today + core.DAY}}, brief).sort("startsAt").limit(6))
    recent = [r async for r in await db.bookings.aggregate([{"$sort": {"updatedAt": -1}}, {"$limit": 20}, {"$unwind": "$activities"}, {"$sort": {"activities.createdAt": -1}}, {"$limit": 8}, {"$project": {"reference": 1, "contactName": 1, "activities": 1}}])]
    halls = await rows(db.halls.find({"active": True}).sort("sortOrder"))
    used = await bookings_between(m0, m1, status={"$in": ["CONFIRMED", "COMPLETED"]})
    named = {h["id"]: h["name"] for h in halls} | await names("halls", [b["hallId"] for b in todays + upcoming])
    for b in todays + upcoming:
        b["hall"] = {"name": named.get(b["hallId"], "Deleted hall")}
    occupancy = []
    for h in halls:
        days = len({b["startsAt"].date() for b in used if b["hallId"] == h["id"]})
        occupancy.append({"name": h["name"], "days": days, "percent": round(days * 100 / (m1 - m0).days)})
    money = None
    if "finance.view" in ROLES[user["role"]]:
        start = month_start(first, -5)
        entries = await money_in(core.start_of(date(2020, 1, 1)), m1)
        spent = [e async for e in db.expenses.find({"spentOn": {"$gte": core.start_of(start), "$lt": m1}})]
        months = [f"{month_start(start, i):%Y-%m}" for i in range(6)]
        owing = [b async for b in db.bookings.find({"status": {"$in": core.OWING}}, ["total", "status"])]
        paid = await core.paid_for([b["_id"] for b in owing])
        left = [x for b in owing if (x := core.balance(b, paid[b["_id"]]))]
        money = {
            "months": [{"month": m, "income": sum(e["amount"] for e in entries if f"{e['at']:%Y-%m}" == m), "expenses": sum(e["amount"] for e in spent if f"{e['spentOn']:%Y-%m}" == m)} for m in months],
            "total": sum(e["amount"] for e in entries), "outstanding": sum(left), "outstandingCount": len(left)}
    return {
        "counts": {"total": sum(counts.values()), **{k.lower(): counts.get(k, 0) for k in core.LABEL}}, "today": todays, "upcoming": upcoming, "occupancy": occupancy, "money": money,
        "activity": [{**r["activities"], "booking": {"id": r["_id"], "reference": r["reference"], "contactName": r["contactName"]}} for r in recent], "newEnquiries": await db.enquiries.count_documents({"status": "NEW"})}


# Income and expenses ---------------------------------------------------------------------

@router.get("/expenses", dependencies=[Depends(allow("expenses.manage"))])
async def list_expenses(start: date = Query(alias="from"), to: date = Query()):
    a, z = core.start_of(start), core.start_of(to) + core.DAY
    spent, entries = await rows(db.expenses.find({"spentOn": {"$gte": a, "$lt": z}}).sort([("spentOn", -1), ("_id", -1)])), await money_in(a, z)
    staff = await names("users", [e["recordedById"] for e in spent])
    who = {b["_id"]: out(b) async for b in db.bookings.find({"_id": {"$in": [e["bookingId"] for e in entries]}}, ["reference", "contactName"])}
    income, refunds, costs = sum(e["amount"] for e in entries if not e["refund"]), -sum(e["amount"] for e in entries if e["refund"]), sum(e["amount"] for e in spent)
    return {"expenses": [{**e, "recordedBy": staff.get(e["recordedById"])} for e in spent], "payments": [{**e, "booking": who[e["bookingId"]]} for e in entries], "totals": {"income": income, "refunds": refunds, "spent": costs, "net": income - refunds - costs}}


async def expense_form(category: ExpenseCategory = Form(), description: text(200) = Form(), amount: SomeMoney = Form(), spentOn: date = Form(), method: EXPENSE_METHODS = Form(), attachment: UploadFile | None = File(None)) -> dict:
    data = {"category": category, "description": description, "amount": amount, "spentOn": core.start_of(spentOn), "method": method}
    if attachment and attachment.filename:
        data["attachment"] = await media.upload(await attachment.read(media.LIMIT + 1), "receipts", ("jpg", "png", "webp", "pdf"))
    return data


@router.post("/expenses", status_code=201)
async def add_expense(user: dict = Depends(allow("expenses.manage")), data: dict = Depends(expense_form)):
    return out(await insert("expenses", {"attachment": None, **data, "recordedById": user["_id"]}))


@router.put("/expenses/{id}", dependencies=[Depends(allow("expenses.manage"))])
async def edit_expense(id: int, data: dict = Depends(expense_form)):
    return out(await change("expenses", id, data, "That expense"))


@router.delete("/expenses/{id}", dependencies=[Depends(allow("expenses.manage"))])
async def delete_expense(id: int):
    await fetch("expenses", id, "That expense")
    await remove("expenses", id, "That expense")
    return OK


# Reports ---------------------------------------------------------------------------------

def col(key: str, label: str, money: bool = False) -> dict:
    return {"key": key, "label": label, "money": money}


def report(title: str, columns: list[dict], lines: list[dict], note: str = "", skip: tuple = ()) -> dict:
    totals = {columns[0]["key"]: "Total"}
    for c in columns[1:]:
        if c["key"] not in skip and lines and all(isinstance(r[c["key"]], int) for r in lines):
            totals[c["key"]] = sum(r[c["key"]] for r in lines)
    return {"title": title, "note": note, "columns": columns, "rows": lines, "totals": totals}


def by_period(title: str, label: str, key):
    async def build(start, end):
        groups: dict[str, dict] = {}
        for b in await bookings_between(start, end):
            r = groups.setdefault(key(b["startsAt"]), {"period": key(b["startsAt"]), "bookings": 0, **{s.lower(): 0 for s in core.LABEL}, "guests": 0, "value": 0})
            r["bookings"] += 1
            r[b["status"].lower()] += 1
            if b["status"] in core.OWING:
                r["guests"] += b["guestCount"]
                r["value"] += b["total"]
        columns = [col("period", label), col("bookings", "Bookings"), *(col(k.lower(), v) for k, v in core.LABEL.items()), col("guests", "Guests"), col("value", "Booked value", True)]
        return report(title, columns, list(groups.values()), "Guests and booked value cover accepted bookings. Booked value is not money received.")
    return build


async def with_paid(start, end, **where) -> list[dict]:
    found = await bookings_between(start, end, **where)
    paid = await core.paid_for([b["_id"] for b in found])
    return [{**b, "paid": paid[b["_id"]], "balance": core.balance(b, paid[b["_id"]])} for b in found]


async def revenue(start, end):
    months: dict[str, dict] = {}
    line = lambda at: months.setdefault(f"{at:%Y-%m}", {"month": f"{at:%Y-%m}", "received": 0, "refunds": 0, "expenses": 0, "net": 0})
    for e in await money_in(start, end):
        line(e["at"])["refunds" if e["refund"] else "received"] += abs(e["amount"])
    async for e in db.expenses.find({"spentOn": {"$gte": start, "$lt": end}}):
        line(e["spentOn"])["expenses"] += e["amount"]
    for r in months.values():
        r["net"] = r["received"] - r["refunds"] - r["expenses"]
    columns = [col("month", "Month"), *(col(k, k.capitalize(), True) for k in ("received", "refunds", "expenses")), col("net", "Net income", True)]
    return report("Revenue", columns, sorted(months.values(), key=lambda r: r["month"]), "Counts money on the day it came in or went out. Unpaid bookings are never included.")


async def payments(start, end):
    entries = await money_in(start, end)
    who = {b["_id"]: b async for b in db.bookings.find({"_id": {"$in": [e["bookingId"] for e in entries]}}, ["reference", "contactName"])}
    lines = [{"id": e["bookingId"], "date": f"{e['at']:%Y-%m-%d}", "booking": who[e["bookingId"]]["reference"], "customer": who[e["bookingId"]]["contactName"], "kind": "Refund" if e["refund"] else "Payment", "method": METHOD[e["method"]], "payref": e["reference"] or "", "amount": e["amount"]} for e in entries]
    return report("Payments", [col("date", "Date"), col("booking", "Booking"), col("customer", "Customer"), col("kind", "Type"), col("method", "Method"), col("payref", "Payment reference"), col("amount", "Amount", True)], lines)


async def outstanding(start, end):
    halls = await names("halls", await db.halls.distinct("_id"))
    lines = [{"id": b["_id"], "booking": b["reference"], "customer": b["contactName"], "phone": b["contactPhone"], "hall": halls.get(b["hallId"], "Deleted hall"), "date": f"{b['startsAt']:%Y-%m-%d}", "total": b["total"], "paid": b["paid"], "balance": b["balance"]} for b in await with_paid(start, end) if b["balance"]]
    return report("Outstanding balances", [col("booking", "Booking"), col("customer", "Customer"), col("phone", "Phone"), col("hall", "Hall"), col("date", "Event date"), col("total", "Total", True), col("paid", "Paid", True), col("balance", "Balance", True)], lines)


def grouped(title: str, label: str, group, extra: bool = False):
    """Bookings added up by hall, event type or customer."""
    async def build(start, end):
        halls, groups = await names("halls", await db.halls.distinct("_id")), {}
        if extra:
            groups = {name: {"name": name, "requests": 0, "accepted": 0, "guests": 0, "value": 0, "received": 0, "days": set()} for name in halls.values()}
        for b in await with_paid(start, end):
            name = group(b, halls)
            r = groups.setdefault(name, {"name": name, "requests": 0, "accepted": 0, "guests": 0, "value": 0, "received": 0, "days": set()})
            r["requests"] += 1
            r["received"] += b["paid"]
            if b["status"] in core.OWING:
                r["accepted"] += 1
                r["guests"] += b["guestCount"]
                r["value"] += b["total"]
            if b["status"] in ("CONFIRMED", "COMPLETED"):
                r["days"].add(b["startsAt"].date())
        lines = [{**r, "days": len(r["days"]), "occupancy": round(len(r["days"]) * 100 / max(1, (end - start).days))} for r in sorted(groups.values(), key=lambda r: -r["received"])]
        columns = [col("name", label), col("requests", "Bookings"), col("accepted", "Accepted"), col("guests", "Guests"), col("value", "Booked value", True), col("received", "Received", True), *([col("days", "Days used"), col("occupancy", "Occupancy %")] if extra else [])]
        return report(title, columns, lines, "By event date. Booked value and guests cover accepted bookings.", ("occupancy",))
    return build


async def expenses(start, end):
    found = [e async for e in db.expenses.find({"spentOn": {"$gte": start, "$lt": end}}).sort("spentOn")]
    staff = await names("users", [e["recordedById"] for e in found])
    lines = [{"date": f"{e['spentOn']:%Y-%m-%d}", "category": e["category"].capitalize(), "description": e["description"], "method": METHOD[e["method"]], "by": staff.get(e["recordedById"], ""), "amount": e["amount"]} for e in found]
    return report("Expenses", [col("date", "Date"), col("category", "Category"), col("description", "Description"), col("method", "Paid by"), col("by", "Recorded by"), col("amount", "Amount", True)], lines)


REPORTS = {
    "daily": by_period("Daily bookings", "Event date", lambda d: f"{d:%Y-%m-%d}"),
    "weekly": by_period("Weekly bookings", "Week starting", lambda d: f"{d - timedelta(days=d.weekday()):%Y-%m-%d}"),
    "monthly": by_period("Monthly bookings", "Event month", lambda d: f"{d:%Y-%m}"),
    "annual": by_period("Annual bookings", "Event year", lambda d: f"{d:%Y}"),
    "revenue": revenue, "payments": payments, "outstanding": outstanding,
    "halls": grouped("Hall performance", "Hall", lambda b, halls: halls.get(b["hallId"], "Deleted hall"), extra=True),
    "events": grouped("Event types", "Event type", lambda b, _: b["eventType"]),
    "customers": grouped("Customers", "Customer", lambda b, _: f"{b['contactName']}, {b['contactPhone']}"),
    "expenses": expenses,
}


@router.get("/reports/{kind}", dependencies=[Depends(allow("reports.view"))])
async def read_report(kind: str, start: date = Query(alias="from"), to: date = Query(), format: Literal["json", "csv", "pdf"] = "json"):
    if kind not in REPORTS:
        raise Problem(404, "That report does not exist.")
    if to < start:
        raise Problem(422, "The end date comes before the start date.")
    result = await REPORTS[kind](core.start_of(start), core.start_of(to) + core.DAY)
    if format == "csv":
        return Response(files.to_csv(result), media_type="text/csv; charset=utf-8")
    if format == "pdf":
        return Response(files.to_pdf(result, f"{start:%d/%m/%Y} to {to:%d/%m/%Y}"), media_type="application/pdf")
    return result
