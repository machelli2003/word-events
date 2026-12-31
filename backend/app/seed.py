"""The starting records. Safe to run again: it only fills what is empty.

    python -m app.seed            fill an empty database
    python -m app.seed --photos   also copy the website's own photos into Cloudinary"""
import asyncio
import sys
from pathlib import Path

from .config import config
from .db import client, create_indexes, db, insert, next_id
from .security import hash_password

IMG = "/images/word-events-centre"
PHOTOS = Path(__file__).parents[2] / "client/public"

# Names, prices, sizes and facilities are the ones published on thewordeventscentre.com, checked 31 December 2026.
# The GH₵400 cleaning fee is part of the advertised total, so the hall price here is the total less 400.
HALLS = [
    ("prophet-tb-joshua", "Prophet TB Joshua", 400, 500, 15100, "Fully air-conditioned, with projector and side TV.", ["Full air conditioning", "Projector", "Side TV", "Fans", "Modern washrooms", "DJ system"],
     [("halls/prophet-tb-joshua-aisle.jpg", "Centre aisle, with red and blue chairs under chandeliers"), ("halls/prophet-tb-joshua.jpg", "Seen from the front corner, with a side TV"), ("halls/prophet-tb-joshua-stage.jpg", "Projector screen and lectern"), ("halls/prophet-tb-joshua-lectern.jpg", "View from beside the lectern"), ("gallery/courtyard-conference-room.jpg", "The hall's sign above the courtyard")]),
    ("abraham-arena", "Abraham Arena", 300, 500, 4000, "An enclosed hall with a long wall of windows.", ["Ceiling fans", "Standing fans", "Modern washrooms", "DJ system"], [("halls/abraham-arena.jpg", "Looking down the hall between two rows of white pillars")]),
    ("joseph-price", "Joseph Price", 300, 500, 3500, "An open hall beside the garden courtyard.", ["Ceiling fans", "DJ system"], [("halls/joseph-price.jpg", "An open tiled hall with white pillars beside the courtyard")]),
    ("simon-peters-pillar", "Simon Peter's Pillar", 100, 150, 2500, "Bright and enclosed, for smaller gatherings.", ["Ceiling fans", "Standing fans", "Contemporary washrooms", "DJ system"], [("halls/simon-peters-pillar.jpg", "A chandelier, and windows along the right wall"), ("gallery/courtyard-simon-dorcas.jpg", "The hall's sign on the upper floor")]),
    ("dorcas-reward", "Dorcas Reward", 100, 150, 2000, "A ground-floor hall for family occasions.", ["Fans", "DJ system"], [("halls/dorcas-reward.jpg", "Dorcas Reward, with its DJ equipment in place"), ("gallery/courtyard-simon-dorcas.jpg", "The hall's sign on the ground floor")]),
]
EXTRAS = [("Professional DJ", "A DJ to run your music."), ("Flower decoration", "Flowers for your hall and high table."), ("Cutlery", "Cutlery for your guests."), ("Printing", "Programmes and invitations."), ("Cosmetology", "Hair, nails and beauty on site."), ("Barbering", "The on-site barbering shop."), ("Laundry", "Clothes and linen.")]
GALLERY = [
    ("halls/prophet-tb-joshua-aisle.jpg", "Prophet TB Joshua", "EVENT_HALLS"), ("gallery/striped-block.jpg", "The striped front block", "PREMISES"), ("interiors/gold-chairs.jpg", "Gold banquet chairs", "EVENT_HALLS"),
    ("facilities/nail-studio.jpg", "The nail studio", "FACILITIES"), ("gallery/turf-staircase.jpg", "Lawn and staircase", "PREMISES"), ("halls/simon-peters-pillar.jpg", "Simon Peter's Pillar", "EVENT_HALLS"),
    ("hero/courtyard.jpg", "The courtyard", "PREMISES"), ("halls/abraham-arena.jpg", "Abraham Arena", "EVENT_HALLS"), ("facilities/salon.jpg", "Salon and barbering", "FACILITIES"), ("halls/joseph-price.jpg", "Joseph Price", "EVENT_HALLS"),
    ("interiors/white-chairs.jpg", "White banquet chairs", "EVENT_HALLS"), ("gallery/courtyard-simon-dorcas.jpg", "Two floors of halls", "PREMISES"), ("facilities/generators.jpg", "Standby generators", "FACILITIES"), ("halls/dorcas-reward.jpg", "Dorcas Reward", "EVENT_HALLS"),
    ("facilities/treatment-room.jpg", "Beauty treatment room", "FACILITIES"), ("interiors/pillared-hall.jpg", "A pillared hall", "EVENT_HALLS"), ("facilities/printing-shop.jpg", "The printing shop", "FACILITIES"), ("hero/street-front.jpg", "From the street", "PREMISES"),
]
PRIVACY = """What we collect
When you book or send a message we keep your name, phone number, email address and the details of your event.

Why we collect it
We use it to manage your booking, take payment, answer you, and keep the records a business must keep.

Payments
Online payments are handled by Paystack. We never see or store your card number or mobile money PIN.

Who else sees it
Our staff, and the services that run this website: hosting, email delivery, photo storage and Paystack. We do not sell your details.

Your choices
Call or write to us to see, correct or remove your details. Some payment records must be kept by law."""
TERMS = """Booking
A booking request is not confirmed until we accept it and the payment we ask for has been received. Your booking page always shows its current status.

Prices
The price shown for each hall includes the cleaning fee. Extras without a price are quoted before you pay.

Payment
Your booking page shows how much is due and by when. If payment is not received in time, the date is released to other customers.

Changes, cancellations and refunds
Call reception as early as you can. We will tell you what is possible for your booking before anything is changed.

Capacity
The number of guests must not go above the limit shown for the hall."""

# Starting values for the owner to review in Settings. None of these rules are published by the centre.
SETTINGS = {
    "_id": "site", "businessName": "The Word Events Centre", "phone": "+233249323268", "whatsapp": "+233249323268", "email": None, "address": "Doblo-Gonno Road, Achiaman, Amasaman, Greater Accra, Ghana", "plusCode": "MMX2+7X Achiaman",
    "directionsUrl": "https://maps.app.goo.gl/zBC53q46NHRieMiz6", "openingInfo": "Open 24 hours, including public holidays", "instagram": None, "facebook": None, "tiktok": None,
    "tagline": "Make Memories Last a Lifetime", "heroText": "Five event halls in Achiaman, for 100 to 500 guests.", "heroImage": {"url": f"{IMG}/hero/courtyard.jpg", "publicId": None},
    "aboutTitle": "One address for the whole occasion", "aboutText": "Five halls around a garden courtyard in Achiaman, near Amasaman.\n\nSeating, sound, security, backup power, a salon and a printing shop are all on site.",
    "seoTitle": "The Word Events Centre | Event halls in Amasaman, Accra", "seoDescription": "Five event halls in Achiaman, Amasaman for weddings, funerals, conferences and church programmes. 100 to 500 guests. See prices and book online.", "privacyText": PRIVACY, "termsText": TERMS,
    "requireApproval": True, "requestHoldHours": 72, "paymentHoldHours": 48, "oneEventPerDay": True, "defaultDurationHrs": 8, "setupHours": 0, "cleanupHours": 2, "minNoticeDays": 1, "maxAdvanceMonths": 12,
    "checklist": ["Hall preparation", "Cleaning", "Equipment checks", "Seating arrangements", "Sound system preparation", "Final inspection"],
    "allowFull": True, "allowDeposit": True, "depositType": "PERCENT", "depositPercent": 50, "depositAmount": 100000, "balanceDueDays": 7, "reminderDays": 3, "paymentInstructions": "Call reception on 024 932 3268 to pay by cash, mobile money or bank transfer.",
}


async def fill() -> None:
    await db.settings.update_one({"_id": "site"}, {"$setOnInsert": SETTINGS}, upsert=True)
    if not await db.halls.find_one():
        for order, (slug, name, fewest, most, price, summary, facilities, photos) in enumerate(HALLS):
            await insert("halls", {"slug": slug, "name": name, "summary": summary, "description": summary, "capacityMin": fewest, "capacityMax": most, "venuePrice": price * 100, "cleaningFee": 40000, "facilities": facilities, "active": True, "sortOrder": order,
                                   "photos": [{"id": await next_id("photos"), "url": f"{IMG}/{file}", "alt": alt, "publicId": None} for file, alt in photos]})
    if not await db.services.find_one():
        for order, (name, description) in enumerate(EXTRAS):
            await insert("services", {"name": name, "description": description, "price": None, "isPackage": False, "includes": [], "active": True, "sortOrder": order})
    if not await db.gallery.find_one():
        for order, (file, caption, category) in enumerate(GALLERY):
            await insert("gallery", {"url": f"{IMG}/{file}", "publicId": None, "caption": caption, "category": category, "published": True, "sortOrder": order})
    if config.admin_email and len(config.admin_password) >= 10 and not await db.users.find_one():
        await insert("users", {"name": config.admin_name, "email": config.admin_email.lower(), "phone": None, "role": "SUPER_ADMIN", "active": True, "passwordHash": await hash_password(config.admin_password), "tokenVersion": 0, "lastLoginAt": None})


async def move_photos() -> None:
    """Copies each local photo to Cloudinary once and points every record at the copy."""
    from .media import upload
    done: dict[str, dict] = {}

    async def moved(item: dict) -> dict:
        if item["url"].startswith(IMG):
            if item["url"] not in done:
                done[item["url"]] = await upload((PHOTOS / item["url"].lstrip("/")).read_bytes(), "website")
                print("Copied", item["url"])
            # The same file can be used in several places, so publicId stays empty: deleting one use must not break the others.
            return {**item, "url": done[item["url"]]["url"]}
        return item

    async for hall in db.halls.find():
        await db.halls.update_one({"_id": hall["_id"]}, {"$set": {"photos": [await moved(p) for p in hall["photos"]]}})
    async for photo in db.gallery.find():
        await db.gallery.update_one({"_id": photo["_id"]}, {"$set": {"url": (await moved(photo))["url"]}})
    site = await db.settings.find_one({"_id": "site"})
    await db.settings.update_one({"_id": "site"}, {"$set": {"heroImage": await moved(site["heroImage"])}})


async def main() -> None:
    await create_indexes()
    await fill()
    if "--photos" in sys.argv:
        await move_photos()
    print("Halls:", await db.halls.count_documents({}), "Staff:", await db.users.count_documents({}))
    await client.close()


if __name__ == "__main__":
    asyncio.run(main())
