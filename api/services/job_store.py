"""In-memory progress tracker for long-running upload jobs.

Immediate uploads (YouTube download + TikTok chunked upload) run in a
background thread; the frontend polls/streams this store instead of
blocking on one long HTTP request. Deliberately not DB-backed — jobs are
short-lived (seconds to a couple minutes) and don't need to survive a
server restart, unlike ScheduledUpload rows.
"""
from __future__ import annotations

import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Callable, Optional

ProgressCallback = Callable[[str, Optional[float]], None]


@dataclass
class Job:
    id: str
    status: str = "running"  # running | succeeded | failed
    stage: str = "Starting…"
    percent: Optional[float] = None
    message: Optional[str] = None
    updated_at: float = field(default_factory=time.monotonic)


_jobs: dict[str, Job] = {}
_lock = threading.Lock()
_TTL_SECONDS = 600  # finished jobs are pruned after this so memory doesn't grow


def create_job() -> Job:
    job = Job(id=uuid.uuid4().hex)
    with _lock:
        _jobs[job.id] = job
        _prune_locked()
    return job


def get_job(job_id: str) -> Optional[Job]:
    with _lock:
        return _jobs.get(job_id)


def update(job_id: str, **kwargs) -> None:
    with _lock:
        job = _jobs.get(job_id)
        if not job:
            return
        for k, v in kwargs.items():
            setattr(job, k, v)
        job.updated_at = time.monotonic()


def progress_callback_for(job_id: str) -> ProgressCallback:
    """Adapts the store's `update()` into the (stage, percent) callback
    shape threaded through Video.py / tiktok.py."""
    def _cb(stage: str, percent: Optional[float]) -> None:
        update(job_id, stage=stage, percent=percent)
    return _cb


def _prune_locked() -> None:
    now = time.monotonic()
    stale = [
        jid for jid, j in _jobs.items()
        if j.status != "running" and now - j.updated_at > _TTL_SECONDS
    ]
    for jid in stale:
        del _jobs[jid]
