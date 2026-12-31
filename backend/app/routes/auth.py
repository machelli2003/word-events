from fastapi import APIRouter, Depends, Request, Response

from ..db import db, insert, now
from ..errors import Problem
from ..schemas import Login, NewPassword
from ..security import end_session, hash_password, ip_of, limit, password_matches, refresh_session, sign_out_everywhere, signed_in, start_session

router = APIRouter(prefix="/auth", tags=["Sign in"])


@router.post("/login")
async def login(form: Login, request: Request, response: Response):
    email = form.email.strip().lower()
    await limit(f"login:{ip_of(request)}", 20, 15)
    await limit(f"login:{email}", 8, 15)
    user = await db.users.find_one({"email": email})
    if not await password_matches(form.password, user and user["passwordHash"]) or not user["active"]:
        raise Problem(401, "That email and password do not match.")
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"lastLoginAt": now()}})
    await insert("audit", {"userId": user["_id"], "user": user["name"], "action": "Signed in", "path": None})
    return await start_session(response, user)


@router.post("/refresh")
async def refresh(request: Request, response: Response):
    return await refresh_session(request, response)


@router.post("/logout")
async def logout(request: Request, response: Response):
    await end_session(request, response)
    return {"ok": True}


@router.post("/password")
async def change_password(form: NewPassword, response: Response, user: dict = Depends(signed_in)):
    await limit(f"password:{user['_id']}", 8, 15)
    if not await password_matches(form.current, user["passwordHash"]):
        raise Problem(422, "Your current password is not right.", current="Not right.")
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"passwordHash": await hash_password(form.next)}})
    await sign_out_everywhere(user["_id"])
    return await start_session(response, await db.users.find_one({"_id": user["_id"]}))
