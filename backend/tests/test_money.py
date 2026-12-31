import asyncio
import hashlib
import hmac
import json
from datetime import timedelta

from app import booking as core
from app import notify, paystack
from app.db import db, now
from conftest import request_for, rule

TODAY = str(now().date())


async def accepted(web, owner, **kwargs) -> dict:
    """A booking the centre has accepted, seen the way its customer sees it."""
    await db.rates.delete_many({})
    made = (await web.post("/public/bookings", json=request_for(**kwargs))).json()
    b = await db.bookings.find_one({"reference": made["reference"]})
    await web.post(f"/admin/bookings/{b['_id']}/status", json={"status": "AWAITING_PAYMENT"}, headers=owner)
    return {"id": b["_id"], "path": f"/public/bookings/{made['reference']}", "headers": {"X-Booking-Token": made["token"]}}


async def pay(web, b, kind="DEPOSIT") -> str:
    r = await web.post(f"{b['path']}/pay", json={"kind": kind}, headers=b["headers"])
    assert r.status_code == 200, r.text
    return (await db.payments.find_one({"bookingId": b["id"]}, sort=[("_id", -1)]))["reference"]


async def webhook(web, event: str, data: dict, key="sk_test_fake"):
    body = json.dumps({"event": event, "data": data}).encode()
    return await web.post("/public/payments/webhook", content=body, headers={"X-Paystack-Signature": hmac.new(key.encode(), body, hashlib.sha512).hexdigest()})


async def test_deposit_then_balance(web, owner, paystack_api):
    b = await accepted(web, owner)
    mine = (await web.get(b["path"], headers=b["headers"])).json()
    assert mine["options"] == {"DEPOSIT": 775_000, "FULL": 1_550_000}
    ref = await pay(web, b)
    assert paystack_api.asked[ref]["amount"] == 775_000 and paystack_api.asked[ref]["currency"] == "GHS"
    # Coming back from Paystack proves nothing until Paystack is asked.
    assert (await web.get(b["path"], headers=b["headers"])).json()["paid"] == 0
    assert (await web.post("/public/payments/verify", json={"reference": ref})).json() == {"status": "SUCCESS"}
    mine = (await web.get(b["path"], headers=b["headers"])).json()
    assert (mine["status"], mine["paid"], mine["balance"], mine["options"]) == ("CONFIRMED", 775_000, 775_000, {"FULL": 775_000})
    await web.post("/public/payments/verify", json={"reference": await pay(web, b, "FULL")})
    mine = (await web.get(b["path"], headers=b["headers"])).json()
    assert (mine["balance"], mine["options"]) == (0, {})
    assert (await web.post(f"{b['path']}/pay", json={"kind": "FULL"}, headers=b["headers"])).status_code == 409


async def test_webhook_signature_and_repeats(web, owner, paystack_api):
    b = await accepted(web, owner)
    ref = await pay(web, b)
    assert (await webhook(web, "charge.success", {"reference": ref}, key="wrong")).status_code == 401
    assert (await db.payments.find_one({"reference": ref}))["status"] == "PENDING"
    results = await asyncio.gather(*(webhook(web, "charge.success", {"reference": ref}) for _ in range(10)), web.post("/public/payments/verify", json={"reference": ref}))
    assert {r.status_code for r in results} == {200}
    assert (await core.paid_for([b["id"]]))[b["id"]] == 775_000
    history = [a["message"] for a in (await db.bookings.find_one({"_id": b["id"]}))["activities"]]
    assert len([m for m in history if "received" in m and m.startswith("Online")]) == 1 and len([m for m in history if m.startswith("Confirmed")]) == 1
    assert await db.tasks.count_documents({"bookingId": b["id"]}) == 6
    assert (await webhook(web, "charge.success", {"reference": "unknown"})).status_code == 200


async def test_wrong_amount_or_currency_never_counts(web, owner, paystack_api):
    for days, change in ((30, {"amount": 100}), (35, {"currency": "NGN"})):
        b = await accepted(web, owner, days=days)
        ref = await pay(web, b)
        paystack_api.amount, paystack_api.currency = change.get("amount"), change.get("currency", "GHS")
        assert (await web.post("/public/payments/verify", json={"reference": ref})).json()["status"] == "FAILED"
        assert (await web.get(b["path"], headers=b["headers"])).json()["status"] == "AWAITING_PAYMENT"


async def test_failed_abandoned_and_unreachable(web, owner, paystack_api):
    b = await accepted(web, owner)
    ref = await pay(web, b)
    paystack_api.down = True
    assert (await web.post("/public/payments/verify", json={"reference": ref})).status_code == 502
    paystack_api.down, paystack_api.status = False, "abandoned"
    assert (await web.post("/public/payments/verify", json={"reference": ref})).json()["status"] == "PENDING"
    await db.payments.update_one({"reference": ref}, {"$set": {"createdAt": now() - timedelta(days=2)}})
    await paystack.catch_up()
    assert (await db.payments.find_one({"reference": ref}))["status"] == "CANCELLED"
    ref, paystack_api.status = await pay(web, b), "failed"
    assert (await web.post("/public/payments/verify", json={"reference": ref})).json()["status"] == "FAILED"


async def test_a_missed_webhook_is_caught_up(web, owner, paystack_api):
    b = await accepted(web, owner)
    ref = await pay(web, b)
    await db.payments.update_one({"reference": ref}, {"$set": {"createdAt": now() - timedelta(minutes=10)}})
    await paystack.catch_up()
    assert (await db.bookings.find_one({"_id": b["id"]}))["status"] == "CONFIRMED"


async def test_paying_after_the_hold_ran_out_is_recorded_not_confirmed(web, owner, paystack_api):
    b = await accepted(web, owner)
    ref = await pay(web, b)
    await db.bookings.update_one({"_id": b["id"]}, {"$set": {"expiresAt": now() - timedelta(minutes=1)}})
    await core.release_expired()
    await db.rates.delete_many({})
    assert (await web.post("/public/bookings", json=request_for(phone="0245550109"))).status_code == 201
    await web.post("/public/payments/verify", json={"reference": ref})
    late = await db.bookings.find_one({"_id": b["id"]})
    assert late["status"] == "CANCELLED" and "after this booking was cancelled" in late["activities"][-1]["message"]
    assert (await core.paid_for([b["id"]]))[b["id"]] == 775_000


async def test_payment_rules(web, owner, paystack_api):
    b = await accepted(web, owner)
    show = lambda: web.get(b["path"], headers=b["headers"])
    await rule(allowFull=False)
    assert (await show()).json()["options"] == {"DEPOSIT": 775_000}
    await rule(allowDeposit=False, allowFull=True)
    assert (await show()).json()["options"] == {"FULL": 1_550_000}
    await rule(allowDeposit=True, depositType="AMOUNT", depositAmount=200_000)
    assert (await show()).json()["options"]["DEPOSIT"] == 200_000
    assert (await web.put("/admin/settings", json={"allowDeposit": False, "allowFull": False}, headers=owner)).status_code == 422
    assert core.deposit_for(333, {"allowDeposit": True, "depositType": "PERCENT", "depositPercent": 50}) == 167


async def test_the_browser_cannot_mark_a_booking_paid(web, owner):
    b = await accepted(web, owner)
    for path in (b["path"], f"{b['path']}/status", f"{b['path']}/payments"):
        for method in ("POST", "PUT", "PATCH"):
            assert (await web.request(method, path, json={"status": "CONFIRMED", "paid": 1_550_000}, headers=b["headers"])).status_code in (404, 405)


async def record(web, owner, id, amount, method="CASH", **extra):
    return await web.post(f"/admin/bookings/{id}/payments", json={"amount": amount, "method": method, "receivedOn": TODAY, **extra}, headers=owner)


async def test_office_payments_and_refunds(web, owner, as_role):
    b = await accepted(web, owner)
    assert (await record(web, owner, b["id"], 1_550_001)).status_code == 422
    assert (await record(web, owner, b["id"], 500_000)).json()["status"] == "AWAITING_PAYMENT"
    d = (await record(web, owner, b["id"], 275_000, "MOBILE_MONEY")).json()
    assert (d["status"], d["paid"], d["balance"]) == ("CONFIRMED", 775_000, 775_000)
    path = f"/admin/bookings/{b['id']}/payments/{d['payments'][1]['id']}/refund"
    assert (await web.post(path, json={"amount": 100, "reason": "Test"}, headers=await as_role("MANAGER"))).status_code == 403
    both = await asyncio.gather(*(web.post(path, json={"amount": 300_000, "reason": "Overpaid"}, headers=owner) for _ in range(2)))
    assert sorted(r.status_code for r in both) == [200, 422]
    d = (await web.get(f"/admin/bookings/{b['id']}", headers=owner)).json()
    assert (d["paid"], d["balance"]) == (475_000, 1_075_000)


async def test_paystack_refund(web, owner, paystack_api):
    b = await accepted(web, owner)
    ref = await pay(web, b, "FULL")
    await web.post("/public/payments/verify", json={"reference": ref})
    payment = await db.payments.find_one({"reference": ref})
    paystack_api.refund = "pending"
    path = f"/admin/bookings/{b['id']}/payments/{payment['_id']}/refund"
    assert (await web.post(path, json={"amount": 550_000, "reason": "Fewer hours"}, headers=owner)).json()["paid"] == 1_550_000
    assert (await web.post(path, json={"amount": 1_100_000, "reason": "Too much"}, headers=owner)).status_code == 422
    paystack_api.refund = "processed"
    await webhook(web, "refund.processed", {"transaction_reference": ref})
    await webhook(web, "refund.processed", {"transaction_reference": ref})
    assert (await core.paid_for([b["id"]]))[b["id"]] == 1_000_000
    paystack_api.refund = "failed"
    await web.post(path, json={"amount": 1_000_000, "reason": "Cancelled"}, headers=owner)
    row = await db.payments.find_one({"_id": payment["_id"]})
    assert row["refundTotal"] == 550_000 and row["refunds"][1]["status"] == "FAILED"


async def test_the_books_add_up(web, owner):
    a, b = await accepted(web, owner), await accepted(web, owner, hall=5, days=33, eventType="Funeral")
    first = (await record(web, owner, a["id"], 1_000_000)).json()["payments"][0]["id"]
    await record(web, owner, b["id"], 240_000, "BANK_TRANSFER")
    await web.post(f"/admin/bookings/{a['id']}/payments/{first}/refund", json={"amount": 100_000, "reason": "Discount"}, headers=owner)
    form = {"category": "UTILITIES", "description": "Generator fuel", "amount": "150050", "spentOn": TODAY, "method": "CASH"}
    assert (await web.post("/admin/expenses", data=form, headers=owner)).status_code == 201
    totals = (await web.get(f"/admin/expenses?from={TODAY}&to={TODAY}", headers=owner)).json()["totals"]
    assert totals == {"income": 1_240_000, "refunds": 100_000, "spent": 150_050, "net": 989_950}
    money = (await web.get("/admin/dashboard", headers=owner)).json()["money"]
    assert (money["total"], money["outstanding"], money["outstandingCount"]) == (1_140_000, 650_000, 1)
    period = f"from={TODAY}&to={(now() + timedelta(days=60)).date()}"
    get = lambda kind: web.get(f"/admin/reports/{kind}?{period}", headers=owner)
    assert (await get("revenue")).json()["totals"]["net"] == 989_950
    assert (await get("payments")).json()["totals"]["amount"] == 1_140_000
    assert (await get("outstanding")).json()["totals"]["balance"] == 650_000
    assert (await get("halls")).json()["totals"]["received"] == 1_140_000
    assert {r["name"]: r["value"] for r in (await get("events")).json()["rows"]} == {"Wedding": 1_550_000, "Funeral": 240_000}
    for kind in ("daily", "weekly", "monthly", "annual", "customers", "expenses"):
        assert (await get(kind)).json()["rows"], kind


async def test_downloads(web, owner):
    b = await accepted(web, owner, fullName="=HYPERLINK(1) Ɛsi Ɔforiwaa")
    p = (await record(web, owner, b["id"], 775_000)).json()["payments"][0]["id"]
    period = f"from={TODAY}&to={TODAY}"
    csv = (await web.get(f"/admin/reports/payments?{period}&format=csv", headers=owner)).content.decode("utf-8-sig")
    assert "'=HYPERLINK(1)" in csv and "7750.00" in csv and ",'," not in csv
    for path in (f"/admin/reports/payments?{period}&format=pdf", f"/admin/reports/daily?{period}&format=pdf", f"/admin/bookings/{b['id']}/payments/{p}/receipt"):
        assert (await web.get(path, headers=owner)).content.startswith(b"%PDF-")
    assert (await web.get(f"{b['path']}/receipts/{p}", headers=b["headers"])).content.startswith(b"%PDF-")
    assert (await web.get(f"{b['path']}/receipts/{p}")).status_code == 404


async def test_messages_say_what_really_happened(web, owner, monkeypatch):
    b = await accepted(web, owner)
    await asyncio.gather(*notify.running)
    assert {n["status"] async for n in db.notifications.find()} == {"NOT_SET_UP"}

    async def refuse(_):
        raise notify.httpx.ConnectError("no")
    monkeypatch.setitem(notify.CHANNELS, "EMAIL", (refuse, lambda: True))
    await notify.notify("EVENT_REMINDER", b["id"], key="once")
    await notify.notify("EVENT_REMINDER", b["id"], key="once")
    await asyncio.gather(*notify.running)
    for _ in range(3):
        await notify.retry()
    rows = [n async for n in db.notifications.find({"key": "once"})]
    assert len(rows) == 1 and (rows[0]["status"], rows[0]["tries"]) == ("FAILED", 3)


async def test_reminders_go_once(web, owner):
    b = await accepted(web, owner, days=2)
    await web.post(f"/admin/bookings/{b['id']}/status", json={"status": "CONFIRMED"}, headers=owner)
    for _ in range(3):
        await notify.reminders()
    kinds = [n["kind"] async for n in db.notifications.find({"key": {"$exists": True}})]
    assert sorted(kinds) == ["EVENT_REMINDER", "PAYMENT_REMINDER"]
