"""Halls, customers, website content, staff and settings."""
import re

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile

from .. import booking as core
from .. import media
from ..db import change, db, fetch, insert, missing, next_id, now, out, remove, rows
from ..errors import Problem
from ..schemas import CustomerIn, EnquiryPatch, GalleryCategory, GalleryPatch, HallIn, HallPatch, Order, ServiceIn, SettingsIn, StaffIn, TestimonialIn, text
from ..security import allow, hash_password, sign_out_everywhere
from .bookings import search_filter, with_money

router = APIRouter(tags=["Management"])
OK = {"ok": True}
needs = lambda permission: [Depends(allow(permission))]
BY_ORDER = [("sortOrder", 1), ("_id", 1)]


# Halls -----------------------------------------------------------------------------------

@router.get("/halls", dependencies=needs("halls.view"))
async def list_halls():
    counts = {c["_id"]: c["n"] async for c in await db.bookings.aggregate([{"$group": {"_id": "$hallId", "n": {"$sum": 1}}}])}
    return [{**h, "bookingCount": counts.get(h["id"], 0)} for h in await rows(db.halls.find().sort(BY_ORDER))]


@router.post("/halls", status_code=201, dependencies=needs("halls.manage"))
async def add_hall(form: HallIn):
    slug = re.sub(r"[^a-z0-9]+", "-", re.sub(r"['’]", "", form.name.lower())).strip("-") or "hall"
    if await db.halls.find_one({"slug": slug}):
        slug = f"{slug}-{await next_id('slugs')}"
    order = form.sortOrder if form.sortOrder is not None else await db.halls.count_documents({})
    return out(await insert("halls", {**form.model_dump(), "slug": slug, "sortOrder": order, "photos": []}))


@router.put("/halls/{id}", dependencies=needs("halls.manage"))
async def edit_hall(id: int, form: HallIn):
    return out(await change("halls", id, form.model_dump(exclude_none=True), "That hall"))


@router.patch("/halls/{id}", dependencies=needs("halls.manage"))
async def update_hall(id: int, form: HallPatch):
    return out(await change("halls", id, form.model_dump(exclude_none=True) or {"_id": id}, "That hall"))


@router.delete("/halls/{id}", dependencies=needs("halls.manage"))
async def delete_hall(id: int):
    if await db.bookings.find_one({"hallId": id}):
        raise Problem(409, "This hall has bookings on record. Switch it off instead.")
    await remove("halls", id, "That hall")
    return OK


@router.post("/halls/{id}/photos", status_code=201, dependencies=needs("halls.manage"))
async def add_hall_photos(id: int, photos: list[UploadFile] = File([])):
    hall = await fetch("halls", id, "That hall")
    added = [{"id": await next_id("photos"), "alt": hall["name"], **p} for p in await media.upload_files(photos, "halls")]
    await db.halls.update_one({"_id": id}, {"$push": {"photos": {"$each": added}}})
    return OK


@router.post("/halls/{id}/photos/order", dependencies=needs("halls.manage"))
async def order_hall_photos(id: int, form: Order):
    hall = await fetch("halls", id, "That hall")
    place = {photo: i for i, photo in enumerate(form.ids)}
    await change("halls", id, {"photos": sorted(hall["photos"], key=lambda p: place.get(p["id"], 999))}, "That hall")
    return OK


@router.delete("/halls/{id}/photos/{photo_id}", dependencies=needs("halls.manage"))
async def remove_hall_photo(id: int, photo_id: int):
    hall = await fetch("halls", id, "That hall")
    photo = next((p for p in hall["photos"] if p["id"] == photo_id), None) or missing("That photo")
    await media.delete(photo.get("publicId"))
    await db.halls.update_one({"_id": id}, {"$pull": {"photos": {"id": photo_id}}})
    return OK


# Customers -------------------------------------------------------------------------------

@router.get("/customers", dependencies=needs("customers.view"))
async def list_customers(search: str = Query("", max_length=80)):
    found = await rows(db.customers.find(search_filter(search.strip(), "fullName", "email", phone="phone") if search.strip() else {}).sort("fullName").limit(300))
    bookings = await with_money(await rows(db.bookings.find({"customerId": {"$in": [c["id"] for c in found]}}, ["customerId", "hallId", "total", "status", "startsAt"])))
    result = []
    for c in found:
        own = [b for b in bookings if b["customerId"] == c["id"]]
        result.append({**c, "bookingCount": len(own), "paid": sum(b["paid"] for b in own), "balance": sum(b["balance"] for b in own), "lastEvent": max((b["startsAt"] for b in own), default=None)})
    return result


@router.get("/customers/{id}", dependencies=needs("customers.view"))
async def customer(id: int):
    c = out(await fetch("customers", id, "That customer"))
    bookings = await with_money(await rows(db.bookings.find({"customerId": id}, {"accessToken": 0, "activities": 0, "notes": 0}).sort("startsAt", -1)))
    payments = await rows(db.payments.find({"bookingId": {"$in": [b["id"] for b in bookings]}, "status": "SUCCESS"}).sort("receivedAt", -1))
    return {**c, "bookings": bookings, "payments": [{**p, "net": core.net(p)} for p in payments], "paid": sum(b["paid"] for b in bookings), "balance": sum(b["balance"] for b in bookings)}


async def phone_is_new(phone: str, id: int = 0) -> None:
    if await db.customers.find_one({"phone": phone, "_id": {"$ne": id}}):
        raise Problem(409, "A customer with that phone number already exists.", phone="Already in use.")


@router.post("/customers", status_code=201, dependencies=needs("customers.manage"))
async def add_customer(form: CustomerIn):
    await phone_is_new(form.phone)
    return out(await insert("customers", form.model_dump()))


@router.put("/customers/{id}", dependencies=needs("customers.manage"))
async def edit_customer(id: int, form: CustomerIn):
    await phone_is_new(form.phone, id)
    return out(await change("customers", id, form.model_dump(), "That customer"))


# Extras and packages ---------------------------------------------------------------------

@router.get("/services", dependencies=needs("services.view"))
async def list_services():
    return await rows(db.services.find().sort(BY_ORDER))


@router.post("/services", status_code=201, dependencies=needs("services.manage"))
async def add_service(form: ServiceIn):
    return out(await insert("services", form.model_dump()))


@router.put("/services/{id}", dependencies=needs("services.manage"))
async def edit_service(id: int, form: ServiceIn):
    return out(await change("services", id, form.model_dump(), "That service"))


@router.delete("/services/{id}", dependencies=needs("services.manage"))
async def delete_service(id: int):
    await remove("services", id, "That service")
    return OK


# Website content -------------------------------------------------------------------------

@router.get("/gallery", dependencies=needs("content.manage"))
async def list_gallery():
    return await rows(db.gallery.find().sort(BY_ORDER))


@router.post("/gallery", status_code=201, dependencies=needs("content.manage"))
async def add_gallery_photos(category: GalleryCategory = Form(), caption: text(160) = Form(), photos: list[UploadFile] = File([])):
    order = await db.gallery.count_documents({})
    for i, photo in enumerate(await media.upload_files(photos, "gallery")):
        await insert("gallery", {**photo, "caption": caption, "category": category, "published": True, "sortOrder": order + i})
    return OK


@router.post("/gallery/order", dependencies=needs("content.manage"))
async def order_gallery(form: Order):
    for i, id in enumerate(form.ids):
        await db.gallery.update_one({"_id": id}, {"$set": {"sortOrder": i}})
    return OK


@router.patch("/gallery/{id}", dependencies=needs("content.manage"))
async def edit_gallery_photo(id: int, form: GalleryPatch):
    return out(await change("gallery", id, form.model_dump(exclude_none=True), "That photo"))


@router.delete("/gallery/{id}", dependencies=needs("content.manage"))
async def delete_gallery_photo(id: int):
    await media.delete((await fetch("gallery", id, "That photo")).get("publicId"))
    await remove("gallery", id, "That photo")
    return OK


@router.post("/hero", dependencies=needs("content.manage"))
async def replace_hero_photo(photos: list[UploadFile] = File([])):
    photo, old = (await media.upload_files(photos[:1], "website"))[0], (await core.settings())["heroImage"]
    await db.settings.update_one({"_id": "site"}, {"$set": {"heroImage": photo}})
    await media.delete(old.get("publicId"))
    return OK


@router.get("/testimonials", dependencies=needs("content.manage"))
async def list_testimonials():
    return await rows(db.testimonials.find().sort("_id", -1))


@router.post("/testimonials", status_code=201, dependencies=needs("content.manage"))
async def add_testimonial(form: TestimonialIn):
    return out(await insert("testimonials", form.model_dump()))


@router.put("/testimonials/{id}", dependencies=needs("content.manage"))
async def edit_testimonial(id: int, form: TestimonialIn):
    return out(await change("testimonials", id, form.model_dump(), "That review"))


@router.delete("/testimonials/{id}", dependencies=needs("content.manage"))
async def delete_testimonial(id: int):
    await remove("testimonials", id, "That review")
    return OK


@router.get("/enquiries", dependencies=needs("enquiries.manage"))
async def list_enquiries():
    return await rows(db.enquiries.find().sort("_id", -1).limit(300))


@router.patch("/enquiries/{id}", dependencies=needs("enquiries.manage"))
async def update_enquiry(id: int, form: EnquiryPatch):
    return out(await change("enquiries", id, form.model_dump(), "That enquiry"))


# Staff -----------------------------------------------------------------------------------

@router.get("/staff", dependencies=needs("staff.manage"))
async def list_staff():
    return await rows(db.users.find().sort("_id"), "passwordHash", "tokenVersion")


async def email_is_new(email: str, id: int = 0) -> None:
    if await db.users.find_one({"email": email, "_id": {"$ne": id}}):
        raise Problem(409, "That email already has an account.", email="Already in use.")


@router.post("/staff", status_code=201, dependencies=needs("staff.manage"))
async def add_staff(form: StaffIn):
    if not form.password:
        raise Problem(422, "Set a password for this account.", password="Use at least 10 characters.")
    await email_is_new(form.email)
    data = form.model_dump(exclude={"password"})
    return out(await insert("users", {**data, "passwordHash": await hash_password(form.password), "tokenVersion": 0, "lastLoginAt": None}), "passwordHash", "tokenVersion")


@router.put("/staff/{id}")
async def edit_staff(id: int, form: StaffIn, user: dict = Depends(allow("staff.manage"))):
    old = await fetch("users", id, "That staff account")
    if id == user["_id"] and (form.role != old["role"] or not form.active):
        raise Problem(409, "You cannot change your own role or switch off your own account.")
    await email_is_new(form.email, id)
    data = form.model_dump(exclude={"password"})
    if form.password:
        data["passwordHash"] = await hash_password(form.password)
    row = await change("users", id, data, "That staff account")
    if form.password or form.role != old["role"] or form.active != old["active"]:
        await sign_out_everywhere(id)
    return out(row, "passwordHash", "tokenVersion")


@router.get("/audit", dependencies=needs("staff.manage"))
async def audit_log(page: int = Query(1, ge=1)):
    total = await db.audit.count_documents({})
    return {"pages": max(1, -(-total // 50)), "rows": await rows(db.audit.find().sort("_id", -1).skip((page - 1) * 50).limit(50))}


# Settings --------------------------------------------------------------------------------

@router.get("/settings", dependencies=needs("settings.manage"))
async def read_settings():
    from .. import paystack
    from ..config import config
    from ..notify import CHANNELS
    connected = {"paystack": paystack.ready(), "cloudinary": bool(config.cloudinary_url) and "KEY:SECRET" not in config.cloudinary_url, "email": CHANNELS["EMAIL"][1]()}
    return {**out(await core.settings()), "connected": connected}


@router.put("/settings", dependencies=needs("settings.manage"))
async def save_settings(form: SettingsIn):
    sent = form.model_dump(exclude_unset=True)
    rules = {**await core.settings(), **sent}
    if not rules["allowFull"] and not rules["allowDeposit"]:
        raise Problem(422, "Allow full payment, a deposit, or both.")
    await db.settings.update_one({"_id": "site"}, {"$set": {**sent, "updatedAt": now()}})
    return OK


@router.get("/notifications", dependencies=needs("bookings.manage"))
async def list_notifications():
    found = await rows(db.notifications.find({}, {"body": 0}).sort("_id", -1).limit(100))
    refs = {b["_id"]: b["reference"] async for b in db.bookings.find({"_id": {"$in": [n["bookingId"] for n in found]}}, ["reference"])}
    return [{**n, "reference": refs.get(n["bookingId"])} for n in found]
