"""Read-only history of immediate/bulk uploads (see api/services/upload_logs.py
for how rows get written — from inside the upload job threads)."""
from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, select

from api.db import get_session
from api.models import UploadLog
from api.schemas import UploadLogDetail, UploadLogListItem

router = APIRouter(prefix="/api/logs", tags=["logs"])


@router.get("", response_model=List[UploadLogListItem])
def list_logs(
    limit: int = Query(default=50, le=200),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    username: Optional[str] = Query(default=None),
    session: Session = Depends(get_session),
):
    q = select(UploadLog).order_by(UploadLog.created_at.desc()).limit(limit)
    if status_filter:
        q = q.where(UploadLog.status == status_filter)
    if username:
        q = q.where(UploadLog.username == username)
    return session.exec(q).all()


@router.get("/{log_id}", response_model=UploadLogDetail)
def get_log(log_id: int, session: Session = Depends(get_session)):
    row = session.get(UploadLog, log_id)
    if not row:
        raise HTTPException(status_code=404, detail="log not found")
    return row


@router.delete("/{log_id}", status_code=204)
def delete_log(log_id: int, session: Session = Depends(get_session)):
    row = session.get(UploadLog, log_id)
    if not row:
        raise HTTPException(status_code=404, detail="log not found")
    session.delete(row)
    session.commit()
