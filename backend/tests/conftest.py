"""Tests need a real MongoDB, because the double-booking rule lives in the database. Set TEST_MONGODB_URI to use another one."""
import json
import os
from datetime import timedelta

os.environ.update(MONGODB_URI=os.getenv("TEST_MONGODB_URI", "mongodb://127.0.0.1:27017"), DB_NAME="word_events_test", JWT_SECRET="test-secret-" + "x" * 40, SITE_URL="http://localhost:5173",
                  ADMIN_EMAIL="owner@test.com", ADMIN_PASSWORD="owner-password", PAYSTACK_SECRET_KEY="sk_test_fake", BREVO_API_KEY="", CLOUDINARY_URL="")

import httpx
import pytest

from app import paystack, seed
from app.booking import settings
from app.db import create_indexes, db, insert, now
from app.main import app
from app.security import hash_password

PASSWORD = "staff-password"


class FakePaystack:
    """Answers like Paystack's API and remembers what it was asked."""

    def __init__(self):
        self.status, self.amount, self.currency, self.refund, self.asked, self.down = "success", None, "GHS", "processed", {}, False

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if self.down:
            raise httpx.ConnectError("down")
        path, body = request.url.path, json.loads(request.content or b"{}")
        if path == "/transaction/initialize":
            self.asked[body["reference"]] = body
            data = {"authorization_url": "https://checkout.paystack.com/x", "reference": body["reference"]}
        elif path.startswith("/transaction/verify/"):
            reference = path.rsplit("/", 1)[1]
            data = {"status": self.status, "reference": reference, "amount": self.amount or self.asked[reference]["amount"], "currency": self.currency, "channel": "mobile_money", "paid_at": now().isoformat()}
        elif path == "/refund":
            data = {"id": 77, "status": "pending"}
        else:
            data = {"id": 77, "status": self.refund}
        return httpx.Response(200, json={"status": True, "data": data})


@pytest.fixture(autouse=True)
async def clean():
    await db.client.drop_database(db.name)
    await create_indexes()
    await seed.fill()


@pytest.fixture
async def paystack_api():
    fake, real = FakePaystack(), paystack.http
    paystack.http = httpx.AsyncClient(transport=httpx.MockTransport(fake))
    yield fake
    paystack.http = real


@pytest.fixture
async def web():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://test/api") as client:
        yield client


@pytest.fixture
def as_role(web):
    """`await as_role("MANAGER")` returns the headers of a signed-in manager."""
    async def sign_in(role: str) -> dict:
        email = f"{role.lower()}@test.com"
        if not await db.users.find_one({"email": email}):
            await insert("users", {"name": role.title(), "email": email, "phone": None, "role": role, "active": True, "passwordHash": await hash_password(PASSWORD), "tokenVersion": 0, "lastLoginAt": None})
        r = await web.post("/auth/login", json={"email": email, "password": PASSWORD})
        return {"Authorization": f"Bearer {r.json()['token']}"}
    return sign_in


@pytest.fixture
async def owner(as_role):
    return await as_role("SUPER_ADMIN")


def request_for(hall: int = 1, days: int = 30, start: str = "10:00", hours: int = 6, phone: str = "0245550101", **extra) -> dict:
    return {"hallId": hall, "eventType": "Wedding", "eventDate": str((now() + timedelta(days=days)).date()), "startTime": start, "durationHours": hours, "guestCount": 100, "fullName": "Ama Mensah", "phone": phone, "email": "ama@example.com", **extra}


async def rule(**changes) -> dict:
    await db.settings.update_one({"_id": "site"}, {"$set": changes})
    return await settings()
