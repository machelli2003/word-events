"""Photos and receipts, kept in Cloudinary."""
import hashlib
import time
from urllib.parse import urlparse

import httpx
from fastapi import UploadFile

from .config import config
from .errors import Problem

http = httpx.AsyncClient(timeout=60)
LIMIT = 8 * 1024 * 1024


def kind_of(data: bytes) -> str | None:
    """Reads the file itself. A name or type sent by the browser proves nothing."""
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return "pdf" if data.startswith(b"%PDF-") else None


async def upload(data: bytes, folder: str, allowed=("jpg", "png", "webp")) -> dict:
    kind = kind_of(data)
    if len(data) > LIMIT:
        raise Problem(422, "Each file must be 8 MB or smaller.")
    if kind not in allowed:
        raise Problem(422, f"Choose a {', '.join(allowed).upper()} file.")
    return await _send("upload", {"folder": f"word-events-centre/{folder}"}, {"file": (f"file.{kind}", data)})


async def upload_files(files: list[UploadFile], folder: str) -> list[dict]:
    if not files or len(files) > 20:
        raise Problem(422, "Choose between 1 and 20 photos.", photos="Choose at least one photo.")
    return [await upload(await f.read(LIMIT + 1), folder) for f in files]


async def delete(public_id: str | None) -> None:
    if public_id:
        await _send("destroy", {"public_id": public_id})


async def _send(action: str, params: dict, files: dict | None = None) -> dict:
    account = urlparse(config.cloudinary_url)
    if not account.password or account.username == "KEY":
        raise Problem(503, "Photo uploads are not set up yet. Add the Cloudinary key first.")
    params["timestamp"] = int(time.time())
    signed = "&".join(f"{k}={params[k]}" for k in sorted(params)) + account.password
    try:
        r = await http.post(f"https://api.cloudinary.com/v1_1/{account.hostname}/image/{action}", data={**params, "api_key": account.username, "signature": hashlib.sha1(signed.encode()).hexdigest()}, files=files)
        r.raise_for_status()
    except httpx.HTTPError:
        raise Problem(502, "The photo service did not accept that. Try again.")
    body = r.json()
    return {"url": body.get("secure_url"), "publicId": body.get("public_id")}
