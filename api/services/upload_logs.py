"""Persistent history of immediate/bulk uploads (not scheduled ones — those
already have their own table). Backs the Logs page."""
from __future__ import annotations

from typing import Optional

from sqlmodel import Session

from api.db import engine, now_utc
from api.models import UploadLog


def create_log(
    job_id: str, username: str, source_type: str, source_ref: str, title: str, is_bulk: bool = False
) -> int:
    with Session(engine) as s:
        row = UploadLog(
            job_id=job_id,
            username=username,
            source_type=source_type,
            source_ref=source_ref,
            title=title,
            is_bulk=is_bulk,
        )
        s.add(row)
        s.commit()
        s.refresh(row)
        return row.id


def finish_log(log_id: int, status: str, stage: str, message: Optional[str], output: str) -> None:
    with Session(engine) as s:
        row = s.get(UploadLog, log_id)
        if not row:
            return
        row.status = status
        row.stage = stage
        row.message = message
        row.output = output
        row.updated_at = now_utc()
        s.add(row)
        s.commit()
