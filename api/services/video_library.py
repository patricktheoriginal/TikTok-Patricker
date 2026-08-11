"""Shared helpers for files living in VideosDirPath — used by the video
browser, immediate uploads (which now persist their source there instead of a
throwaway temp file), drafts, and repost. One place for the path-traversal
guard so every caller gets the same protection.
"""
from __future__ import annotations

import os
import re
import time
import uuid

from fastapi import HTTPException

from tiktok_uploader.Config import Config


def videos_dir() -> str:
    d = os.path.join(os.getcwd(), Config.get().videos_dir)
    os.makedirs(d, exist_ok=True)
    return d


def safe_path(name: str) -> str:
    """Rejects path traversal — `name` must resolve to a direct child of
    videos_dir and actually exist."""
    d = videos_dir()
    full = os.path.normpath(os.path.join(d, name))
    if not full.startswith(os.path.normpath(d) + os.sep) or not os.path.isfile(full):
        raise HTTPException(status_code=404, detail="video not found")
    return full


_UNSAFE = re.compile(r"[^A-Za-z0-9_.\-]+")


def save_new_file(data: bytes, original_filename: str) -> str:
    """Persist raw bytes into the library under a unique, filesystem-safe
    name derived from the original filename. Returns the stored filename
    (not a path) — what every other endpoint expects as `name`."""
    base = _UNSAFE.sub("_", os.path.basename(original_filename or "upload.mp4"))
    stem, ext = os.path.splitext(base)
    if not ext:
        ext = ".mp4"
    name = f"{stem}{ext}"
    d = videos_dir()
    if os.path.exists(os.path.join(d, name)):
        name = f"{stem}-{int(time.time())}-{uuid.uuid4().hex[:6]}{ext}"
    with open(os.path.join(d, name), "wb") as f:
        f.write(data)
    return name
