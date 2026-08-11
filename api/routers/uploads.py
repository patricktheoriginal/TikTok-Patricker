"""Immediate upload endpoint — job-based instead of one blocking request.

Two content types kick off a background job and return a `job_id` right
away (the YouTube download + effects + TikTok chunked upload together can
take well over a minute, too long to hold a single HTTP request open):
  * multipart/form-data with a `video` file + form fields — read into a temp
    file *before* the response, uploaded via the adapter in a worker thread.
  * application/json with {youtube_url, ...} — resolved via yt-dlp then
    uploaded, all in a worker thread.

Each job also writes a permanent UploadLog row (see api/services/
upload_logs.py) capturing status, final message, and the full stdout the
underlying uploader printed — that's what backs the Logs page.

The frontend follows live progress via `GET /jobs/{id}/events` (SSE),
mirroring the noVNC login flow's event stream.

Scheduling is NOT handled here — see /api/schedules.
"""
from __future__ import annotations

import asyncio
import json
import os
import threading
from typing import AsyncIterator

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from sqlmodel import Session, select

from sse_starlette.sse import EventSourceResponse

from api.db import engine, get_session, now_utc
from api.models import Account
from api.schemas import (
    BulkJobsCreated,
    BulkUploadYouTubeRequest,
    LibraryUploadRequest,
    UploadJobCreated,
    UploadJobRead,
    UploadOptions,
    UploadYouTubeRequest,
)
from api.services import job_store, output_capture, tiktok_adapter, upload_logs, video_library, youtube
from api.services.effects import apply_effects

router = APIRouter(prefix="/api/uploads", tags=["uploads"])


def _require_account(session: Session, username: str) -> Account:
    acct = session.exec(select(Account).where(Account.username == username)).first()
    if not acct:
        raise HTTPException(status_code=404, detail=f"account '{username}' not found")
    if not acct.has_valid_session:
        raise HTTPException(status_code=409, detail=f"account '{username}' has no valid session; re-login required")
    return acct


def _touch_last_used(username: str) -> None:
    with Session(engine) as s:
        acct = s.exec(select(Account).where(Account.username == username)).first()
        if acct:
            acct.last_used_at = now_utc()
            acct.updated_at = now_utc()
            s.add(acct)
            s.commit()


_set_log_video_name = upload_logs.set_video_name


def _run_file_upload(job_id: str, username: str, title: str, options: dict, video_path: str, video_name: str) -> None:
    # video_path already lives in the library (VideosDirPath) — persisted by
    # the endpoint before this thread starts, so it isn't deleted afterward
    # (unlike the effects temps below). This is what makes repost/drafts work.
    log_id = upload_logs.create_log(job_id, username, "local", video_name, title, video_name=video_name)
    cb = job_store.progress_callback_for(job_id)
    temps: list[str] = []
    result_info: dict = {}
    with output_capture.capture() as buf:
        try:
            upload_path, temps = apply_effects(video_path, options, cb)
            cb("Uploading to TikTok…", 0)
            ok = tiktok_adapter.upload_from_options(
                username, upload_path, title, options, progress_cb=cb, result_info=result_info
            )
        except Exception as e:
            job_store.update(job_id, status="failed", stage="Failed", message=str(e))
            upload_logs.finish_log(log_id, "failed", "Failed", str(e), buf.getvalue())
            return
        finally:
            for p in temps:
                try:
                    os.unlink(p)
                except OSError:
                    pass

        if ok:
            _touch_last_used(username)
            job_store.update(job_id, status="succeeded", stage="Done", percent=100, message="upload completed")
            upload_logs.finish_log(
                log_id, "succeeded", "Done", "upload completed", buf.getvalue(),
                post_url=result_info.get("post_url"),
            )
        else:
            job_store.update(job_id, status="failed", stage="Failed", message="upload failed")
            upload_logs.finish_log(log_id, "failed", "Failed", "upload failed", buf.getvalue())


def _run_youtube_upload(job_id: str, username: str, title: str, youtube_url: str, options: dict) -> None:
    log_id = upload_logs.create_log(job_id, username, "youtube", youtube_url, title)
    cb = job_store.progress_callback_for(job_id)
    with output_capture.capture() as buf:
        try:
            video_path = youtube.download(youtube_url, progress_cb=cb)
            _set_log_video_name(log_id, os.path.basename(video_path))
        except Exception as e:
            msg = f"youtube download failed: {e}"
            job_store.update(job_id, status="failed", stage="Failed", message=msg)
            upload_logs.finish_log(log_id, "failed", "Failed", msg, buf.getvalue())
            return

        temps: list[str] = []
        result_info: dict = {}
        try:
            upload_path, temps = apply_effects(video_path, options, cb)
            cb("Uploading to TikTok…", 0)
            ok = tiktok_adapter.upload_from_options(
                username, upload_path, title, options, progress_cb=cb, result_info=result_info
            )
        except Exception as e:
            msg = f"upload failed: {e}"
            job_store.update(job_id, status="failed", stage="Failed", message=msg)
            upload_logs.finish_log(log_id, "failed", "Failed", msg, buf.getvalue())
            return
        finally:
            for p in temps:
                try:
                    os.unlink(p)
                except OSError:
                    pass

        if ok:
            _touch_last_used(username)
            job_store.update(job_id, status="succeeded", stage="Done", percent=100, message="upload completed")
            upload_logs.finish_log(
                log_id, "succeeded", "Done", "upload completed", buf.getvalue(),
                post_url=result_info.get("post_url"),
            )
        else:
            job_store.update(job_id, status="failed", stage="Failed", message="upload failed")
            upload_logs.finish_log(log_id, "failed", "Failed", "upload failed", buf.getvalue())


def _run_bulk_upload_for(
    job_id: str, username: str, title: str, options: dict, video_path: str,
    source_type: str, source_ref: str, shared_output: str, video_name: str = None,
) -> None:
    """One account's share of a bulk job. `video_path` is already
    downloaded/watermarked/scored with music by the caller — only the
    per-account TikTok upload runs here, so N accounts don't each
    re-process the same file. `shared_output` (the caller's captured
    download/effects output) is prepended to this account's own log so the
    history entry has full context even though that work happened once."""
    log_id = upload_logs.create_log(
        job_id, username, source_type, source_ref, title, is_bulk=True, video_name=video_name
    )
    cb = job_store.progress_callback_for(job_id)
    with output_capture.capture() as buf:
        try:
            cb("Uploading to TikTok…", 0)
            ok = tiktok_adapter.upload_from_options(username, video_path, title, options, progress_cb=cb)
        except Exception as e:
            job_store.update(job_id, status="failed", stage="Failed", message=str(e))
            upload_logs.finish_log(log_id, "failed", "Failed", str(e), shared_output + buf.getvalue())
            return
        if ok:
            _touch_last_used(username)
            job_store.update(job_id, status="succeeded", stage="Done", percent=100, message="upload completed")
            upload_logs.finish_log(log_id, "succeeded", "Done", "upload completed", shared_output + buf.getvalue())
        else:
            job_store.update(job_id, status="failed", stage="Failed", message="upload failed")
            upload_logs.finish_log(log_id, "failed", "Failed", "upload failed", shared_output + buf.getvalue())


def _run_bulk_file(job_ids: dict[str, str], title: str, options: dict, video_path: str, video_name: str) -> None:
    # video_path is already persisted in the library by the endpoint — not
    # deleted here, so it stays repostable (only the effects temps below are).
    def broadcast(stage: str, percent) -> None:
        for jid in job_ids.values():
            job_store.update(jid, stage=stage, percent=percent)

    temps: list[str] = []
    with output_capture.capture() as buf:
        try:
            upload_path, temps = apply_effects(video_path, options, broadcast)
        except Exception as e:
            for jid in job_ids.values():
                job_store.update(jid, status="failed", stage="Failed", message=f"effects failed: {e}")
            for username, jid in job_ids.items():
                log_id = upload_logs.create_log(
                    jid, username, "local", video_name, title, is_bulk=True, video_name=video_name
                )
                upload_logs.finish_log(log_id, "failed", "Failed", f"effects failed: {e}", buf.getvalue())
            return
        shared_output = buf.getvalue()

    threads = [
        threading.Thread(
            target=_run_bulk_upload_for,
            args=(jid, username, title, options, upload_path, "local", video_name, shared_output, video_name),
            daemon=True,
        )
        for username, jid in job_ids.items()
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    for p in temps:
        try:
            os.unlink(p)
        except OSError:
            pass


def _run_bulk_youtube(job_ids: dict[str, str], title: str, youtube_url: str, options: dict) -> None:
    def broadcast(stage: str, percent) -> None:
        for jid in job_ids.values():
            job_store.update(jid, stage=stage, percent=percent)

    with output_capture.capture() as buf:
        try:
            video_path = youtube.download(youtube_url, progress_cb=broadcast)
            video_name = os.path.basename(video_path)
        except Exception as e:
            msg = f"youtube download failed: {e}"
            for username, jid in job_ids.items():
                job_store.update(jid, status="failed", stage="Failed", message=msg)
                log_id = upload_logs.create_log(jid, username, "youtube", youtube_url, title, is_bulk=True)
                upload_logs.finish_log(log_id, "failed", "Failed", msg, buf.getvalue())
            return

        temps: list[str] = []
        try:
            upload_path, temps = apply_effects(video_path, options, broadcast)
        except Exception as e:
            msg = f"effects failed: {e}"
            for username, jid in job_ids.items():
                job_store.update(jid, status="failed", stage="Failed", message=msg)
                log_id = upload_logs.create_log(
                    jid, username, "youtube", youtube_url, title, is_bulk=True, video_name=video_name
                )
                upload_logs.finish_log(log_id, "failed", "Failed", msg, buf.getvalue())
            return
        shared_output = buf.getvalue()

    threads = [
        threading.Thread(
            target=_run_bulk_upload_for,
            args=(jid, username, title, options, upload_path, "youtube", youtube_url, shared_output, video_name),
            daemon=True,
        )
        for username, jid in job_ids.items()
    ]
    for t in threads:
        t.start()
    # Note: unlike the file path, the downloaded video isn't cleaned up here —
    # matches the single-upload YouTube behavior (VideosDirPath keeps the
    # last download), and per-account threads are still reading it.


@router.post("/bulk/file", response_model=BulkJobsCreated, status_code=202)
async def upload_bulk_file(
    usernames_json: str = Form(...),
    title: str = Form(..., max_length=2200),
    options_json: str = Form("{}"),
    video: UploadFile = File(...),
    session: Session = Depends(get_session),
):
    try:
        usernames = json.loads(usernames_json)
        if not isinstance(usernames, list) or not usernames:
            raise ValueError
    except (json.JSONDecodeError, ValueError):
        raise HTTPException(status_code=422, detail="usernames_json must be a non-empty JSON array")
    for u in usernames:
        _require_account(session, u)
    try:
        options = UploadOptions.model_validate_json(options_json)
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"invalid options_json: {e}")

    video_name = video_library.save_new_file(await video.read(), video.filename or "upload.mp4")
    video_path = os.path.join(video_library.videos_dir(), video_name)

    job_ids = {u: job_store.create_job().id for u in usernames}
    for jid in job_ids.values():
        job_store.update(jid, stage="Queued…", percent=0)
    threading.Thread(
        target=_run_bulk_file,
        args=(job_ids, title, options.model_dump(), video_path, video_name),
        daemon=True,
    ).start()
    return BulkJobsCreated(jobs=job_ids)


@router.post("/bulk/youtube", response_model=BulkJobsCreated, status_code=202)
def upload_bulk_youtube(
    payload: BulkUploadYouTubeRequest,
    session: Session = Depends(get_session),
):
    for u in payload.usernames:
        _require_account(session, u)
    job_ids = {u: job_store.create_job().id for u in payload.usernames}
    for jid in job_ids.values():
        job_store.update(jid, stage="Queued…", percent=0)
    threading.Thread(
        target=_run_bulk_youtube,
        args=(job_ids, payload.title, payload.youtube_url, payload.options.model_dump()),
        daemon=True,
    ).start()
    return BulkJobsCreated(jobs=job_ids)


@router.post("/file", response_model=UploadJobCreated, status_code=202)
async def upload_file(
    username: str = Form(...),
    title: str = Form(..., max_length=2200),
    options_json: str = Form("{}"),
    video: UploadFile = File(...),
    session: Session = Depends(get_session),
):
    _require_account(session, username)
    try:
        options = UploadOptions.model_validate_json(options_json)
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"invalid options_json: {e}")

    # Must read the upload while the request is still open — a worker thread
    # can't pull from `video` after this handler returns. Persisted straight
    # into the library (not a throwaway temp file) so it stays repostable.
    video_name = video_library.save_new_file(await video.read(), video.filename or "upload.mp4")
    video_path = os.path.join(video_library.videos_dir(), video_name)

    job = job_store.create_job()
    job_store.update(job.id, stage="Queued…", percent=0)
    threading.Thread(
        target=_run_file_upload,
        args=(job.id, username, title, options.model_dump(), video_path, video_name),
        daemon=True,
    ).start()
    return UploadJobCreated(job_id=job.id)


@router.post("/youtube", response_model=UploadJobCreated, status_code=202)
def upload_youtube(
    payload: UploadYouTubeRequest,
    session: Session = Depends(get_session),
):
    _require_account(session, payload.username)
    job = job_store.create_job()
    job_store.update(job.id, stage="Queued…", percent=0)
    threading.Thread(
        target=_run_youtube_upload,
        args=(job.id, payload.username, payload.title, payload.youtube_url, payload.options.model_dump()),
        daemon=True,
    ).start()
    return UploadJobCreated(job_id=job.id)


@router.post("/library", response_model=UploadJobCreated, status_code=202)
def upload_from_library(payload: LibraryUploadRequest, session: Session = Depends(get_session)):
    """Upload a video that's already in VideosDirPath — no new bytes to
    receive. Backs 'repost' (Logs page) and 'upload from draft'."""
    _require_account(session, payload.username)
    video_path = video_library.safe_path(payload.video_name)
    job = job_store.create_job()
    job_store.update(job.id, stage="Queued…", percent=0)
    threading.Thread(
        target=_run_file_upload,
        args=(job.id, payload.username, payload.title, payload.options.model_dump(), video_path, payload.video_name),
        daemon=True,
    ).start()
    return UploadJobCreated(job_id=job.id)


def _run_file_queue(job_ids: list[str], username: str, title: str, options: dict, files: list[tuple[str, str]]) -> None:
    """Sequential (not parallel) uploads of several local files to ONE
    account — deliberately one-at-a-time to keep the request pattern
    TikTok sees from a single session no different from manual back-to-back
    posts, unlike bulk mode which fans a single video out across accounts."""
    for job_id, (video_path, video_name) in zip(job_ids, files):
        _run_file_upload(job_id, username, title, options, video_path, video_name)


@router.post("/queue/file", response_model=BulkJobsCreated, status_code=202)
async def upload_queue_file(
    username: str = Form(...),
    title: str = Form(..., max_length=2200),
    options_json: str = Form("{}"),
    videos: list[UploadFile] = File(...),
    session: Session = Depends(get_session),
):
    """Several local videos, one account, uploaded one after another. Each
    file gets its own job_id/progress row (returned keyed by filename)."""
    _require_account(session, username)
    if not videos:
        raise HTTPException(status_code=422, detail="at least one video is required")
    try:
        options = UploadOptions.model_validate_json(options_json)
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"invalid options_json: {e}")

    files: list[tuple[str, str]] = []
    job_ids: dict[str, str] = {}
    for v in videos:
        video_name = video_library.save_new_file(await v.read(), v.filename or "upload.mp4")
        video_path = os.path.join(video_library.videos_dir(), video_name)
        files.append((video_path, video_name))
        job = job_store.create_job()
        job_store.update(job.id, stage="Queued…", percent=0)
        job_ids[video_name] = job.id

    threading.Thread(
        target=_run_file_queue,
        args=(list(job_ids.values()), username, title, options.model_dump(), files),
        daemon=True,
    ).start()
    return BulkJobsCreated(jobs=job_ids)


@router.get("/jobs/{job_id}", response_model=UploadJobRead)
def get_job(job_id: str):
    job = job_store.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="job not found")
    return UploadJobRead(id=job.id, status=job.status, stage=job.stage, percent=job.percent, message=job.message)


@router.get("/jobs/{job_id}/events")
async def job_events(job_id: str, request: Request):
    """SSE stream of {stage, percent, status} updates, terminates once the
    job reaches succeeded/failed (or the client disconnects)."""

    async def stream() -> AsyncIterator[dict]:
        last_sent = None
        while True:
            if await request.is_disconnected():
                return
            job = job_store.get_job(job_id)
            if not job:
                yield {"event": "error", "data": "unknown job"}
                return
            payload = {"status": job.status, "stage": job.stage, "percent": job.percent, "message": job.message}
            if payload != last_sent:
                last_sent = payload
                yield {"event": "progress", "data": _json(payload)}
            if job.status in ("succeeded", "failed"):
                return
            await asyncio.sleep(0.5)

    return EventSourceResponse(stream())


def _json(d: dict) -> str:
    return json.dumps(d)
