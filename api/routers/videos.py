"""Browse videos already on the shared volume (VideosDirPath/)."""
from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from api.schemas import VideoFileInfo
from api.services import thumbnails
from tiktok_uploader.Config import Config

router = APIRouter(prefix="/api/videos", tags=["videos"])


def _videos_dir() -> str:
    return os.path.join(os.getcwd(), Config.get().videos_dir)


def _safe_path(name: str) -> str:
    """Rejects path traversal — `name` must resolve to a direct child of
    videos_dir, matching what list_videos() actually returned."""
    d = _videos_dir()
    full = os.path.normpath(os.path.join(d, name))
    if not full.startswith(os.path.normpath(d) + os.sep) or not os.path.isfile(full):
        raise HTTPException(status_code=404, detail="video not found")
    return full


@router.get("", response_model=List[VideoFileInfo])
def list_videos():
    d = _videos_dir()
    if not os.path.isdir(d):
        return []
    out: list[VideoFileInfo] = []
    for name in sorted(os.listdir(d)):
        full = os.path.join(d, name)
        if not os.path.isfile(full):
            continue
        st = os.stat(full)
        out.append(
            VideoFileInfo(
                name=name,
                size_bytes=st.st_size,
                modified_at=datetime.fromtimestamp(st.st_mtime, tz=timezone.utc),
                duration_seconds=thumbnails.probe_duration_seconds(d, name),
            )
        )
    return out


@router.get("/{name}/thumbnail")
def get_thumbnail(name: str):
    _safe_path(name)  # validates existence + no traversal
    path = thumbnails.ensure_thumbnail(_videos_dir(), name)
    if not path:
        raise HTTPException(status_code=404, detail="thumbnail unavailable")
    return FileResponse(path, media_type="image/jpeg")


@router.get("/{name}/stream")
def stream_video(name: str):
    full = _safe_path(name)
    return FileResponse(full, media_type="video/mp4")
