import asyncio
from datetime import timedelta

from app import booking as core
from app.db import db, now
from conftest import request_for, rule


async def book(web, **kwargs):
    await db.rates.delete_many({})
    return await web.post("/public/bookings", json=request_for(**kwargs))


async def test_price_is_the_advertised_total_and_ignores_the_browser(web):
    r = await book(web, total=1, hallPrice=1, cleaningFee=0)
    b = await db.bookings.find_one({"reference": r.json()["reference"]})
    assert (b["hallPrice"], b["cleaningFee"], b["total"], b["status"]) == (1_510_000, 40_000, 1_550_000, "PENDING")
    advertised = {h["name"]: (h["venuePrice"] + h["cleaningFee"]) // 100 for h in (await web.get("/public/site")).json()["halls"]}
    assert advertised == {"Joseph Price": 3900, "Prophet TB Joshua": 15500, "Abraham Arena": 4400, "Simon Peter's Pillar": 2900, "Dorcas Reward": 2400}


async def test_twenty_people_at_once_get_one_booking(web):
    await db.rates.delete_many({})
    results = await asyncio.gather(*(web.post("/public/bookings", json=request_for(phone=f"02455501{i:02}"), headers={"X-Forwarded-For": f"10.0.0.{i}"}) for i in range(20)))
    codes = sorted(r.status_code for r in results)
    assert codes == [201] + [409] * 19
    b = await db.bookings.find_one()
    assert await db.bookings.count_documents({}) == 1 and await db.slots.distinct("bookingId") == [b["_id"]]


async def test_overlapping_times_at_once_never_both_win(web, owner):
    for attempt in range(8):
        days = 40 + attempt
        await asyncio.gather(*(web.post("/admin/bookings", json=request_for(days=days, start=f"{h:02}:00", hours=5, phone=f"02455502{h:02}"), headers=owner) for h in range(6, 16)))
        found = [b async for b in db.bookings.find({"startsAt": {"$gte": core.start_of((now() + timedelta(days=days)).date()), "$lt": core.start_of((now() + timedelta(days=days + 1)).date())}}).sort("startsAt")]
        assert found
        for a, b in zip(found, found[1:]):
            assert a["endsAt"] + timedelta(hours=2) <= b["startsAt"]


async def test_cleaning_time_is_kept_free(web, owner):
    assert (await web.post("/admin/bookings", json=request_for(start="10:00", hours=4), headers=owner)).status_code == 201
    assert (await web.post("/admin/bookings", json=request_for(start="15:30"), headers=owner)).status_code == 409
    assert (await web.post("/admin/bookings", json=request_for(start="16:00"), headers=owner)).status_code == 201
    assert (await web.post("/admin/bookings", json=request_for(start="03:00", hours=6), headers=owner)).status_code == 409
    assert (await web.post("/admin/bookings", json=request_for(hall=2, start="10:00"), headers=owner)).status_code == 201


async def test_one_event_a_day_online_and_overnight_events(web):
    assert (await book(web, start="20:00", hours=8)).status_code == 201
    assert (await book(web, start="08:00", hours=2)).status_code == 409
    assert (await book(web, days=31, start="05:00")).status_code == 409
    assert (await book(web, days=31, start="06:00")).status_code == 201


async def test_calendar_and_times_agree_with_booking(web):
    day = (now() + timedelta(days=30)).date()
    await rule(oneEventPerDay=False)
    await book(web, start="10:00", hours=6)
    times = {t["time"]: t["free"] for t in (await web.get(f"/public/halls/prophet-tb-joshua/times?date={day}&hours=4")).json()["times"]}
    assert times["04:00"] and not times["05:00"] and not times["17:00"] and times["18:00"]
    for hour in ("04:00", "05:00", "18:00"):
        assert ((await book(web, start=hour, hours=4)).status_code == 201) == times[hour]
    await rule(oneEventPerDay=True)
    days = {d["date"]: d["status"] for d in (await web.get(f"/public/halls/prophet-tb-joshua/availability?month={day:%Y-%m}")).json()["days"]}
    assert days[str(day)] == "booked"


async def test_blocked_dates_and_times(web, owner):
    day = str((now() + timedelta(days=30)).date())
    block = await web.post("/admin/blocks", json={"hallId": None, "startDate": day, "endDate": day, "reason": "Repairs"}, headers=owner)
    assert (await book(web)).status_code == 409 and await db.slots.count_documents({}) == 0
    assert (await web.delete(f"/admin/blocks/{block.json()['id']}", headers=owner)).status_code == 200
    await web.post("/admin/blocks", json={"hallId": 1, "startDate": day, "endDate": day, "startTime": "08:00", "endTime": "12:00", "reason": "Visit"}, headers=owner)
    assert (await book(web, start="11:00")).status_code == 409
    assert (await book(web, start="12:00")).status_code == 201
    assert (await web.post("/admin/blocks", json={"hallId": 1, "startDate": day, "endDate": day, "reason": "Repairs"}, headers=owner)).status_code == 409


async def test_moving_a_booking(web, owner):
    a = (await web.post("/admin/bookings", json=request_for(start="08:00", hours=4), headers=owner)).json()["id"]
    b = (await web.post("/admin/bookings", json=request_for(start="16:00", hours=4), headers=owner)).json()["id"]
    before = await db.slots.count_documents({"bookingId": a})
    assert (await web.put(f"/admin/bookings/{a}", json=request_for(start="14:00", hours=4), headers=owner)).status_code == 409
    assert await db.slots.count_documents({"bookingId": a}) == before
    assert (await web.put(f"/admin/bookings/{a}", json=request_for(start="09:00", hours=5), headers=owner)).status_code == 200
    assert (await web.put(f"/admin/bookings/{b}", json=request_for(hall=2, start="09:00"), headers=owner)).json()["total"] == 440_000
    assert await db.slots.count_documents({"bookingId": a}) == 14


async def test_a_hold_runs_out_and_frees_the_date(web, owner):
    first = (await book(web)).json()
    b = await db.bookings.find_one()
    assert timedelta(hours=71) < b["expiresAt"] - now() <= timedelta(hours=72)
    assert (await book(web, phone="0245550102")).status_code == 409
    await db.bookings.update_one({"_id": b["_id"]}, {"$set": {"expiresAt": now() - timedelta(minutes=1)}})
    assert (await book(web, phone="0245550102")).status_code == 201
    mine = (await web.get(f"/public/bookings/{first['reference']}", headers={"X-Booking-Token": first["token"]})).json()
    assert mine["status"] == "CANCELLED" and "hold ran out" in mine["cancelReason"]
    assert (await web.post(f"/admin/bookings/{b['_id']}/status", json={"status": "PENDING"}, headers=owner)).status_code == 409


async def test_status_rules_and_reopening(web, owner):
    await book(web)
    path = "/admin/bookings/1/status"
    assert (await web.post(path, json={"status": "COMPLETED"}, headers=owner)).status_code == 409
    assert (await web.post(path, json={"status": "CONFIRMED"}, headers=owner)).json()["expiresAt"] is None
    assert (await web.post(path, json={"status": "COMPLETED"}, headers=owner)).status_code == 409
    assert (await web.post(path, json={"status": "CANCELLED", "reason": "Changed plans"}, headers=owner)).json()["cancelReason"] == "Changed plans"
    assert await db.slots.count_documents({}) == 0
    assert (await web.post(path, json={"status": "PENDING"}, headers=owner)).status_code == 200
    assert await db.slots.count_documents({}) == 16


async def test_quoted_extras_need_a_price_before_accepting(web, owner):
    await rule(requireApproval=False)
    await book(web, serviceIds=[1])
    b = (await web.get("/admin/bookings/1", headers=owner)).json()
    assert b["status"] == "PENDING"
    assert (await web.post("/admin/bookings/1/status", json={"status": "AWAITING_PAYMENT"}, headers=owner)).status_code == 409
    form = request_for(services=[{"serviceId": 1, "name": "Professional DJ", "price": 70_000}])
    assert (await web.put("/admin/bookings/1", json=form, headers=owner)).json()["total"] == 1_620_000
    assert (await web.post("/admin/bookings/1/status", json={"status": "AWAITING_PAYMENT"}, headers=owner)).status_code == 200


async def test_bad_requests_are_explained(web):
    assert "guestCount" in (await book(web, hall=5, guestCount=151)).json()["fields"]
    assert "phone" in (await book(web, phone="12")).json()["fields"]
    assert "startTime" in (await book(web, start="10:15")).json()["fields"]
    assert (await book(web, days=0)).status_code == 422 and (await book(web, days=500)).status_code == 422
    assert (await book(web, eventType="Boxing")).json()["fields"]["eventType"] == "Choose one."


async def test_a_booking_is_private(web):
    made = (await book(web)).json()
    path = f"/public/bookings/{made['reference']}"
    assert (await web.get(path)).status_code == 404 and (await web.get(path, headers={"X-Booking-Token": "wrong"})).status_code == 404
    assert (await web.post("/public/bookings/find", json={"reference": made["reference"], "phone": "0200000000"})).status_code == 404
    found = await web.post("/public/bookings/find", json={"reference": made["reference"].lower(), "phone": "+233 24 555 0101"})
    assert found.json()["token"] == made["token"]


async def test_one_customer_per_phone_and_history(web, owner):
    await book(web)
    await book(web, days=32, fullName="Someone Else", email="else@example.com")
    people = (await web.get("/admin/customers", headers=owner)).json()
    assert len(people) == 1 and people[0]["fullName"] == "Ama Mensah" and people[0]["bookingCount"] == 2
    assert len((await web.get(f"/admin/customers/{people[0]['id']}", headers=owner)).json()["bookings"]) == 2


async def test_slots_left_by_a_crash_are_swept(web):
    await book(web)
    live = await db.slots.count_documents({})
    await db.slots.insert_one({"_id": "1|lost", "hallId": 1, "at": now() + timedelta(days=9), "date": "x", "bookingId": 999, "madeAt": now() - timedelta(minutes=10)})
    await core.sweep_slots()
    assert await db.slots.count_documents({}) == live


async def test_hall_changes(web, owner):
    hall = (await web.get("/admin/halls", headers=owner)).json()[0]
    await book(web)
    assert (await web.delete(f"/admin/halls/{hall['id']}", headers=owner)).status_code == 409
    assert (await web.patch(f"/admin/halls/{hall['id']}", json={"venuePrice": 1_600_000}, headers=owner)).json()["venuePrice"] == 1_600_000
    assert (await db.bookings.find_one())["hallPrice"] == 1_510_000
    await web.patch(f"/admin/halls/{hall['id']}", json={"active": False}, headers=owner)
    assert len((await web.get("/public/site")).json()["halls"]) == 4
    assert (await web.post("/admin/halls/2/photos", files={"photos": ("x.jpg", b"\xff\xd8\xff123")}, headers=owner)).status_code == 503
    assert (await web.post("/admin/halls/2/photos", files={"photos": ("x.jpg", b"<script>")}, headers=owner)).status_code == 422
