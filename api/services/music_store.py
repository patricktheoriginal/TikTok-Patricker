"""Filesystem access to MusicDir/ — listing and safe path resolution.

Split out from api/routers/music.py so non-HTTP callers (the scheduler,
the effects pipeline) don't need to import a router module and don't get
FastAPI-flavored exceptions from a plain filesystem lookup.
"""
from __future__ import annotations

import os
from datetime import datetime, timezone

from tiktok_uploader.Config import Config

ALLOWED_EXT = {".mp3", ".m4a", ".wav", ".aac", ".ogg"}


def music_dir() -> str:
    return os.path.join(os.getcwd(), Config.get().music_dir)


def list_tracks() -> list[dict]:
    d = music_dir()
    if not os.path.isdir(d):
        return []
    out: list[dict] = []
    for name in sorted(os.listdir(d)):
        full = os.path.join(d, name)
        if not os.path.isfile(full) or os.path.splitext(name)[1].lower() not in ALLOWED_EXT:
            continue
        st = os.stat(full)
        out.append({
            "name": name,
            "size_bytes": st.st_size,
            "modified_at": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc),
        })
    return out


def resolve_track_path(name: str) -> str:
    """Raises FileNotFoundError if `name` doesn't resolve to a real file
    directly inside MusicDir (also blocks path traversal)."""
    d = music_dir()
    full = os.path.normpath(os.path.join(d, name))
    if not full.startswith(os.path.normpath(d) + os.sep) or not os.path.isfile(full):
        raise FileNotFoundError(f"music track '{name}' not found")
    return full
