from datetime import timedelta

import pytest

from app.db import db, now
from app.main import app
from app.security import COOKIE, ROLES
from conftest import PASSWORD, request_for


async def test_sign_in_and_wrong_password(web):
    assert (await web.post("/auth/login", json={"email": "OWNER@test.com", "password": "owner-password"})).json()["user"]["role"] == "SUPER_ADMIN"
    wrong = await web.post("/auth/login", json={"email": "owner@test.com", "password": "nope"})
    missing = await web.post("/auth/login", json={"email": "ghost@test.com", "password": "nope"})
    assert wrong.status_code == missing.status_code == 401 and wrong.json() == missing.json()


async def test_passwords_are_hashed_and_never_returned(web, owner):
    assert (await db.users.find_one())["passwordHash"].startswith("$argon2id$")
    assert "passwordHash" not in (await web.get("/admin/staff", headers=owner)).text


async def test_too_many_sign_ins_are_stopped(web):
    codes = [(await web.post("/auth/login", json={"email": "owner@test.com", "password": "x"})).status_code for _ in range(9)]
    assert codes == [401] * 8 + [429]


async def test_refresh_rotates_and_a_copied_token_ends_the_session(web, owner):
    first = web.cookies[COOKIE]
    assert (await web.post("/auth/refresh")).json()["token"]
    second = web.cookies[COOKIE]
    assert first != second
    await db.sessions.update_many({"usedAt": {"$exists": True}}, {"$set": {"usedAt": now() - timedelta(minutes=5)}})
    web.cookies.clear()
    assert (await web.post("/auth/refresh", headers={"Cookie": f"{COOKIE}={first}"})).json() is None
    assert (await web.post("/auth/refresh", headers={"Cookie": f"{COOKIE}={second}"})).json() is None


async def test_switching_off_an_account_ends_its_access_at_once(web, owner, as_role):
    manager = await as_role("MANAGER")
    person = await db.users.find_one({"role": "MANAGER"})
    form = {"name": person["name"], "email": person["email"], "role": "MANAGER", "active": False}
    assert (await web.put(f"/admin/staff/{person['_id']}", json=form, headers=owner)).status_code == 200
    assert (await web.get("/admin/bookings", headers=manager)).status_code == 401
    assert (await web.post("/auth/login", json={"email": person["email"], "password": PASSWORD})).status_code == 401


def admin_routes():
    paths = app.openapi()["paths"]
    return [(method, path) for path, methods in paths.items() if path.startswith("/api/admin") for method in methods]


async def test_every_admin_route_needs_a_sign_in(web):
    assert len(admin_routes()) > 50
    for method, path in admin_routes():
        r = await web.request(method, path.removeprefix("/api").replace("{kind}", "daily").replace("{", "").replace("}", "")
                              .replace("/id", "/1").replace("payment_id", "1").replace("photo_id", "1").replace("booking_id", "1"))
        assert r.status_code == 401, f"{method} {path} gave {r.status_code}"


@pytest.mark.parametrize("role,path,ok", [
    ("RECEPTIONIST", "/admin/expenses?from=2026-01-01&to=2026-12-31", False), ("RECEPTIONIST", "/admin/bookings", True), ("RECEPTIONIST", "/admin/staff", False), ("RECEPTIONIST", "/admin/operations", False),
    ("MANAGER", "/admin/reports/revenue?from=2026-01-01&to=2026-12-31", True), ("MANAGER", "/admin/settings", False), ("MANAGER", "/admin/audit", False),
    ("ACCOUNTANT", "/admin/expenses?from=2026-01-01&to=2026-12-31", True), ("ACCOUNTANT", "/admin/halls", False), ("STAFF", "/admin/bookings", False), ("STAFF", "/admin/customers", False), ("STAFF", "/admin/operations", True)])
async def test_roles(web, as_role, role, path, ok):
    assert (await web.get(path, headers=await as_role(role))).status_code == (200 if ok else 403)


async def test_receptionist_can_book_but_not_approve(web, as_role):
    desk = await as_role("RECEPTIONIST")
    b = (await web.post("/admin/bookings", json=request_for(), headers=desk)).json()
    assert (await web.post(f"/admin/bookings/{b['id']}/status", json={"status": "CONFIRMED"}, headers=desk)).status_code == 403
    assert (await web.get("/admin/dashboard", headers=desk)).json()["money"] is None


async def test_owner_cannot_lock_themselves_out(web, owner):
    me = await db.users.find_one({"email": "super_admin@test.com"})
    r = await web.put(f"/admin/staff/{me['_id']}", json={"name": "Me", "email": me["email"], "role": "STAFF", "active": True}, headers=owner)
    assert r.status_code == 409


async def test_changes_are_audited_without_their_contents(web, owner):
    await web.post("/admin/staff", json={"name": "New Person", "email": "new@test.com", "role": "STAFF", "password": "very-secret-pass"}, headers=owner)
    rows = (await web.get("/admin/audit", headers=owner)).text
    assert "Add staff" in rows and "very-secret-pass" not in rows


async def test_staff_see_only_their_jobs_and_no_private_details(web, owner, as_role):
    helper = await as_role("STAFF")
    ids = []
    for days in (5, 6):
        b = (await web.post("/admin/bookings", json=request_for(days=days), headers=owner)).json()
        await web.post(f"/admin/bookings/{b['id']}/status", json={"status": "CONFIRMED"}, headers=owner)
        ids.append(b["id"])
    events = (await web.get("/admin/operations", headers=owner)).json()["events"]
    assert [len(e["tasks"]) for e in events] == [6, 6]
    assert (await web.get("/admin/operations", headers=helper)).json()["events"] == []
    mine, other = events[0]["tasks"][0]["id"], events[0]["tasks"][1]["id"]
    person = await db.users.find_one({"role": "STAFF"})
    await web.patch(f"/admin/tasks/{mine}", json={"assigneeId": person["_id"]}, headers=owner)
    seen = (await web.get("/admin/operations", headers=helper)).json()["events"]
    assert [e["id"] for e in seen] == [ids[0]] and [t["id"] for t in seen[0]["tasks"]] == [mine]
    assert not {"contactPhone", "total", "notes"} & set(seen[0])
    assert (await web.patch(f"/admin/tasks/{mine}", json={"done": True}, headers=helper)).json()["doneBy"] == "Staff"
    assert (await web.patch(f"/admin/tasks/{other}", json={"done": True}, headers=helper)).status_code == 403
    assert (await web.patch(f"/admin/tasks/{mine}", json={"title": "Changed"}, headers=helper)).status_code == 403
