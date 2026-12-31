"""Starts the API: errors, the audit trail, routes, and the jobs that run in the background."""
import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import booking, notify, paystack, seed
from .config import config
from .db import client, create_indexes, insert
from .errors import Problem
from .routes import auth, bookings, insights, manage, public


async def every_minute() -> None:
    while True:
        for job in (booking.release_expired, booking.sweep_slots, paystack.catch_up, notify.reminders, notify.retry):
            try:
                result = await job()
                if job is booking.release_expired:
                    for b in result:
                        await notify.notify("BOOKING_CANCELLED", b["_id"])
            except Exception:
                logging.exception("Background job %s failed", job.__name__)
        await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(_: FastAPI):
    await create_indexes()
    await seed.fill()
    jobs = asyncio.create_task(every_minute())
    yield
    jobs.cancel()
    await client.close()


app = FastAPI(title="The Word Events Centre API", version="1.0.0", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=[config.site_url], allow_credentials=True, allow_methods=["*"], allow_headers=["Authorization", "Content-Type", "X-Booking-Token"])


@app.middleware("http")
async def guard(request: Request, call_next):
    """Adds safe headers, and writes every change made by staff to the audit trail."""
    response = await call_next(request)
    response.headers.update({"X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "Cache-Control": "no-store"})
    user = getattr(request.state, "user", None)
    if user and request.method != "GET" and response.status_code < 400:
        # The route's own name says what happened: edit_hall becomes "Edit hall". Form contents are never saved.
        await insert("audit", {"userId": user["_id"], "user": user["name"], "action": request.scope["route"].name.replace("_", " ").capitalize(), "path": request.url.path.removeprefix("/api/admin")})
    return response


@app.exception_handler(Problem)
async def problem(_: Request, error: Problem):
    return JSONResponse({"error": error.message, "fields": error.fields}, error.status)


@app.exception_handler(RequestValidationError)
async def invalid(_: Request, error: RequestValidationError):
    fields = {}
    for e in error.errors():
        name = next((str(p) for p in e["loc"][1:]), "form")
        words = {"missing": "This is required.", "string_too_short": "This is too short." if e.get("input") else "This is required.", "literal_error": "Choose one.", "int_parsing": "Enter a number.", "int_type": "Enter a number.", "date_from_datetime_parsing": "Choose a date."}
        fields.setdefault(name, words.get(e["type"], e["msg"].removeprefix("Value error, ").removesuffix(".") + "."))
    return JSONResponse({"error": fields.get("form") or "Check the highlighted fields.", "fields": fields}, 422)


@app.exception_handler(Exception)
async def unexpected(request: Request, error: Exception):
    logging.error("%s %s failed", request.method, request.url.path, exc_info=error)
    return JSONResponse({"error": "Something went wrong. Refresh the page and try again."}, 500)


admin = APIRouter(prefix="/admin")
for part in (bookings, manage, insights):
    admin.include_router(part.router)
for router in (public.router, auth.router, admin):
    app.include_router(router, prefix="/api")


@app.get("/api/health", tags=["Health"])
async def health():
    await client.admin.command("ping")
    return {"ok": True}
