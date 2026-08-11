"""Browse background-music tracks in MusicDir/ (drop .mp3/.m4a/.wav files
there; they show up as selectable "Music" options on the Upload page)."""
from __future__ import annotations

from typing import List

from fastapi import APIRouter

from api.schemas import MusicTrackInfo
from api.services import music_store

router = APIRouter(prefix="/api/music", tags=["music"])


@router.get("", response_model=List[MusicTrackInfo])
def list_tracks():
    return music_store.list_tracks()
