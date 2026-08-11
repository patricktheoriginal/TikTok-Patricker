"""Browse videos already on the shared volume (VideosDirPath/)."""
from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse

from api.schemas import VideoFileInfo
from api.services import thumbnails, video_library
from tiktok_uploader.Config import Config

router = APIRouter(prefix="/api/videos", tags=["videos"])

# Thin aliases — video_library.py is the shared source of truth (also used by
# uploads.py and drafts.py) so path-traversal handling lives in one place.
_videos_dir = video_library.videos_dir
_safe_path = video_library.safe_path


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


@router.post("", response_model=VideoFileInfo, status_code=201)
async def upload_to_library(video: UploadFile = File(...)):
    """Save a raw file into the library without posting it anywhere — backs
    drafts and 'save for later'. Immediate/bulk uploads via /api/uploads also
    persist here now (see uploads.py) so every uploaded video is repostable."""
    data = await video.read()
    name = video_library.save_new_file(data, video.filename or "upload.mp4")
    st = os.stat(os.path.join(_videos_dir(), name))
    return VideoFileInfo(
        name=name,
        size_bytes=st.st_size,
        modified_at=datetime.fromtimestamp(st.st_mtime, tz=timezone.utc),
        duration_seconds=thumbnails.probe_duration_seconds(_videos_dir(), name),
    )
