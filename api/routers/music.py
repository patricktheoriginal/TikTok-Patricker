"""Browse background-music tracks in MusicDir/ (drop .mp3/.m4a/.wav files
there; they show up as selectable "Music" options on the Upload page)."""
from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, HTTPException

from api.schemas import MusicTrackInfo
from tiktok_uploader.Config import Config

router = APIRouter(prefix="/api/music", tags=["music"])

_ALLOWED_EXT = {".mp3", ".m4a", ".wav", ".aac", ".ogg"}


def _music_dir() -> str:
    return os.path.join(os.getcwd(), Config.get().music_dir)


@router.get("", response_model=List[MusicTrackInfo])
def list_tracks():
    d = _music_dir()
    if not os.path.isdir(d):
        return []
    out: list[MusicTrackInfo] = []
    for name in sorted(os.listdir(d)):
        full = os.path.join(d, name)
        if not os.path.isfile(full) or os.path.splitext(name)[1].lower() not in _ALLOWED_EXT:
            continue
        st = os.stat(full)
        out.append(
            MusicTrackInfo(
                name=name,
                size_bytes=st.st_size,
                modified_at=datetime.fromtimestamp(st.st_mtime, tz=timezone.utc),
            )
        )
    return out


def resolve_track_path(name: str) -> str:
    """Used by the upload routers — raises if `name` doesn't resolve to a
    real file directly inside MusicDir (no path traversal)."""
    d = _music_dir()
    full = os.path.normpath(os.path.join(d, name))
    if not full.startswith(os.path.normpath(d) + os.sep) or not os.path.isfile(full):
        raise HTTPException(status_code=404, detail=f"music track '{name}' not found")
    return full
