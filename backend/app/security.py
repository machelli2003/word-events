"""Passwords, sign-in sessions, roles and rate limits."""
import asyncio
import hashlib
import secrets
from datetime import timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import Request, Response
from pymongo import ReturnDocument

from .config import config
from .db import db, now
from .errors import Problem

ACCESS = timedelta(minutes=15)
REFRESH = timedelta(days=7)
COOKIE = "twec_refresh"

PERMISSIONS = [
    "dashboard.view", "finance.view", "bookings.view", "bookings.create", "bookings.manage", "payments.record", "payments.refund",
    "calendar.view", "calendar.block", "halls.view", "halls.manage", "customers.view", "customers.manage", "services.view", "services.manage",
    "content.manage", "enquiries.manage", "expenses.manage", "reports.view", "operations.view", "operations.manage", "staff.manage", "settings.manage",
]
ROLES = {
    "SUPER_ADMIN": PERMISSIONS,
    "MANAGER": [p for p in PERMISSIONS if p not in ("staff.manage", "settings.manage", "payments.refund")],
    "RECEPTIONIST": ["dashboard.view", "bookings.view", "bookings.create", "calendar.view", "halls.view", "customers.view", "customers.manage", "services.view", "enquiries.manage"],
    "ACCOUNTANT": ["dashboard.view", "finance.view", "bookings.view", "payments.record", "payments.refund", "customers.view", "expenses.manage", "reports.view"],
    "STAFF": ["operations.view"],
}

hasher = PasswordHasher()
_dummy = hasher.hash("no such account")


async def hash_password(password: str) -> str:
    return await asyncio.to_thread(hasher.hash, password)


async def password_matches(password: str, stored: str | None) -> bool:
    """Takes the same time whether or not the account exists."""
    try:
        return await asyncio.to_thread(hasher.verify, stored or _dummy, password) and stored is not None
    except VerificationError:
        return False


def profile(user: dict) -> dict:
    return {"id": user["_id"], "name": user["name"], "email": user["email"], "role": user["role"], "permissions": ROLES[user["role"]]}


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def start_session(response: Response, user: dict, family: str | None = None) -> dict:
    """A short access token for the page, and a refresh token in a cookie that scripts cannot read."""
    refresh = secrets.token_urlsafe(48)
    await db.sessions.insert_one({"_id": _digest(refresh), "userId": user["_id"], "family": family or secrets.token_hex(12), "expiresAt": now() + REFRESH})
    response.set_cookie(COOKIE, refresh, max_age=int(REFRESH.total_seconds()), path="/api/auth", httponly=True, secure=config.secure, samesite="strict")
    access = jwt.encode({"sub": str(user["_id"]), "v": user["tokenVersion"], "exp": now() + ACCESS}, config.jwt_secret, "HS256")
    return {"token": access, "user": profile(user)}


async def refresh_session(request: Request, response: Response) -> dict | None:
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    old = await db.sessions.find_one_and_update({"_id": _digest(token)}, [{"$set": {"usedAt": {"$ifNull": ["$usedAt", now()]}}}], return_document=ReturnDocument.AFTER)
    if not old or old["expiresAt"] < now():
        return None
    # Two tabs may refresh together. Later reuse means the token was copied, so every session in the family ends.
    if old["usedAt"] < now() - timedelta(seconds=30):
        await db.sessions.delete_many({"family": old["family"]})
        return None
    user = await db.users.find_one({"_id": old["userId"], "active": True})
    return user and await start_session(response, user, old["family"])


async def end_session(request: Request, response: Response) -> None:
    old = await db.sessions.find_one({"_id": _digest(request.cookies.get(COOKIE, ""))})
    if old:
        await db.sessions.delete_many({"family": old["family"]})
    response.delete_cookie(COOKIE, path="/api/auth")


async def sign_out_everywhere(user_id: int) -> None:
    await db.users.update_one({"_id": user_id}, {"$inc": {"tokenVersion": 1}})
    await db.sessions.delete_many({"userId": user_id})


async def signed_in(request: Request) -> dict:
    try:
        claims = jwt.decode(request.headers.get("authorization", "").removeprefix("Bearer "), config.jwt_secret, ["HS256"])
    except jwt.PyJWTError:
        raise Problem(401, "Sign in to continue.")
    user = await db.users.find_one({"_id": int(claims["sub"]), "active": True, "tokenVersion": claims["v"]})
    if not user:
        raise Problem(401, "Sign in to continue.")
    request.state.user = user
    return user


def allow(permission: str):
    async def check(request: Request) -> dict:
        user = await signed_in(request)
        if permission not in ROLES[user["role"]]:
            raise Problem(403, "Your role does not have access to this.")
        return user
    return check


def ip_of(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return forwarded or (request.client.host if request.client else "unknown")


async def limit(key: str, times: int, minutes: int) -> None:
    window = int(now().timestamp()) // (minutes * 60)
    row = await db.rates.find_one_and_update(
        {"_id": f"{key}:{window}"}, {"$inc": {"n": 1}, "$setOnInsert": {"expiresAt": now() + timedelta(minutes=minutes)}}, upsert=True, return_document=ReturnDocument.AFTER)
    if row["n"] > times:
        raise Problem(429, "Too many attempts. Wait a few minutes and try again.")
