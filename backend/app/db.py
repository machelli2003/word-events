"""The database connection, its indexes, and small helpers shared by every route."""
from datetime import UTC, datetime

from pymongo import ASCENDING, DESCENDING, AsyncMongoClient, ReturnDocument

from .config import config
from .errors import Problem

client = AsyncMongoClient(config.mongodb_uri, tz_aware=True, serverSelectionTimeoutMS=8000)
db = client[config.db_name]


def now() -> datetime:
    # MongoDB keeps milliseconds, so drop anything finer.
    t = datetime.now(UTC)
    return t.replace(microsecond=t.microsecond // 1000 * 1000)


async def next_id(name: str) -> int:
    row = await db.counters.find_one_and_update({"_id": name}, {"$inc": {"n": 1}}, upsert=True, return_document=ReturnDocument.AFTER)
    return row["n"]


async def insert(name: str, data: dict) -> dict:
    row = {"_id": await next_id(name), **data, "createdAt": data.get("createdAt") or now()}
    await db[name].insert_one(row)
    return row


async def change(name: str, id: int, data: dict, what: str) -> dict:
    row = await db[name].find_one_and_update({"_id": id}, {"$set": data}, return_document=ReturnDocument.AFTER)
    return row or missing(what)


async def fetch(name: str, id: int, what: str) -> dict:
    return await db[name].find_one({"_id": id}) or missing(what)


async def remove(name: str, id: int, what: str) -> None:
    if not (await db[name].delete_one({"_id": id})).deleted_count:
        missing(what)


def missing(what: str):
    raise Problem(404, f"{what} was not found.")


def out(row: dict | None, *hide: str) -> dict | None:
    """A database row as the website reads it: `_id` becomes `id`."""
    return row and {("id" if k == "_id" else k): v for k, v in row.items() if k not in hide}


async def rows(cursor, *hide: str) -> list[dict]:
    return [out(r, *hide) async for r in cursor]


async def names(collection: str, ids) -> dict[int, str]:
    """id -> name, for showing who or which hall without a join."""
    return {r["_id"]: r["name"] async for r in db[collection].find({"_id": {"$in": list({i for i in ids if i})}}, {"name": 1})}


async def create_indexes() -> None:
    unique = {"unique": True}
    await db.users.create_index("email", **unique)
    await db.halls.create_index("slug", **unique)
    await db.customers.create_index("phone", **unique)
    await db.bookings.create_index("reference", **unique)
    await db.bookings.create_index([("status", ASCENDING), ("startsAt", ASCENDING)])
    await db.bookings.create_index([("hallId", ASCENDING), ("startsAt", ASCENDING)])
    await db.bookings.create_index("customerId")
    await db.bookings.create_index("expiresAt", sparse=True)
    # A reserved half hour is one row whose _id is hall + time, so MongoDB itself refuses a double booking.
    await db.slots.create_index([("hallId", ASCENDING), ("at", ASCENDING)])
    await db.slots.create_index("bookingId")
    await db.slots.create_index("at", expireAfterSeconds=60 * 86400, name="old_slots")
    await db.payments.create_index("reference", unique=True, partialFilterExpression={"method": "PAYSTACK"}, name="paystack_reference")
    await db.payments.create_index("bookingId")
    await db.payments.create_index([("status", ASCENDING), ("receivedAt", DESCENDING)])
    await db.expenses.create_index("spentOn")
    await db.tasks.create_index("bookingId")
    await db.tasks.create_index("assigneeId")
    await db.notifications.create_index("key", unique=True, partialFilterExpression={"key": {"$type": "string"}})
    await db.notifications.create_index("status")
    await db.audit.create_index([("createdAt", DESCENDING)])
    await db.sessions.create_index("expiresAt", expireAfterSeconds=0)
    await db.sessions.create_index("family")
    await db.rates.create_index("expiresAt", expireAfterSeconds=0)
