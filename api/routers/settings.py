"""System health + default upload options, for the Settings page."""
from __future__ import annotations

import json
import shutil
from datetime import datetime, timezone

from fastapi import APIRouter

from api.schemas import DefaultUploadOptions, SystemStatus
from api.services import settings_store
from tiktok_uploader.Config import Config

router = APIRouter(prefix="/api/settings", tags=["settings"])


@router.get("/system", response_model=SystemStatus)
def get_system_status():
    hb = settings_store.get(settings_store.SCHEDULER_HEARTBEAT_KEY)
    last_seen = None
    if hb:
        try:
            last_seen = datetime.fromisoformat(hb)
        except ValueError:
            last_seen = None
    cfg = Config.get()
    return SystemStatus(
        ffmpeg_available=shutil.which("ffmpeg") is not None,
        node_available=shutil.which("node") is not None,
        scheduler_last_seen=last_seen,
        cookies_dir=cfg.cookies_dir,
        videos_dir=cfg.videos_dir,
        music_dir=cfg.music_dir,
    )


@router.get("/defaults", response_model=DefaultUploadOptions)
def get_defaults():
    raw = settings_store.get(settings_store.DEFAULT_UPLOAD_OPTIONS_KEY)
    if not raw:
        return DefaultUploadOptions()
    try:
        return DefaultUploadOptions(**json.loads(raw))
    except (json.JSONDecodeError, TypeError):
        return DefaultUploadOptions()


@router.put("/defaults", response_model=DefaultUploadOptions)
def set_defaults(payload: DefaultUploadOptions):
    settings_store.set_(settings_store.DEFAULT_UPLOAD_OPTIONS_KEY, payload.model_dump_json())
    return payload
