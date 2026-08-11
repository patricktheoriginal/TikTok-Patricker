"""Photo/carousel post — BETA. See tiktok_uploader/tiktok.py:upload_photo_post
for why this is marked experimental: TikTok's photo-post API isn't
documented or verified against this project's own traffic, only modeled
after the video flow's shape. Uses the same job/SSE infrastructure as
/api/uploads so the frontend can reuse its progress-watching code as-is.
"""
from __future__ import annotations

import os
import tempfile
import threading
from typing import List

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlmodel import Session

from api.routers.uploads import _require_account, _touch_last_used
from api.schemas import UploadJobCreated, UploadOptions
from api.db import get_session
from api.services import job_store, output_capture, upload_logs
from tiktok_uploader import tiktok as _tiktok

router = APIRouter(prefix="/api/photo", tags=["photo"])


def _run_photo_upload(job_id: str, username: str, title: str, options: dict, image_paths: list[str]) -> None:
    log_id = upload_logs.create_log(job_id, username, "photo", f"{len(image_paths)} images", title)
    cb = job_store.progress_callback_for(job_id)
    with output_capture.capture() as buf:
        try:
            ok = _tiktok.upload_photo_post(
                username,
                image_paths,
                title,
                allow_comment=int(options.get("allow_comment", 1)),
                visibility_type=int(options.get("visibility_type", 0)),
                proxy=str(options.get("proxy", "")) or None,
                progress_cb=cb,
            )
        except Exception as e:
            ok = False
            print(f"[-] Photo post raised: {e}")
        finally:
            for p in image_paths:
                try:
                    os.unlink(p)
                except OSError:
                    pass

        if ok:
            _touch_last_used(username)
            job_store.update(job_id, status="succeeded", stage="Done", percent=100, message="photo post completed")
            upload_logs.finish_log(log_id, "succeeded", "Done", "photo post completed", buf.getvalue())
        else:
            msg = "photo post failed (Beta feature — see output for details)"
            job_store.update(job_id, status="failed", stage="Failed", message=msg)
            upload_logs.finish_log(log_id, "failed", "Failed", msg, buf.getvalue())


@router.post("", response_model=UploadJobCreated, status_code=202)
async def upload_photo_post(
    username: str = Form(...),
    title: str = Form(..., max_length=2200),
    options_json: str = Form("{}"),
    images: List[UploadFile] = File(...),
    session: Session = Depends(get_session),
):
    _require_account(session, username)
    if not (2 <= len(images) <= 35):
        raise HTTPException(status_code=422, detail="Photo posts need between 2 and 35 images")
    try:
        options = UploadOptions.model_validate_json(options_json)
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"invalid options_json: {e}")

    image_paths = []
    for img in images:
        suffix = os.path.splitext(img.filename or "image.jpg")[1] or ".jpg"
        tmp = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
        tmp.write(await img.read())
        tmp.flush()
        tmp.close()
        image_paths.append(tmp.name)

    job = job_store.create_job()
    job_store.update(job.id, stage="Queued…", percent=0)
    threading.Thread(
        target=_run_photo_upload,
        args=(job.id, username, title, options.model_dump(), image_paths),
        daemon=True,
    ).start()
    return UploadJobCreated(job_id=job.id)
