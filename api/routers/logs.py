"""Read-only history of immediate/bulk uploads (see api/services/upload_logs.py
for how rows get written — from inside the upload job threads)."""
from __future__ import annotations

import re
from collections import Counter
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, select

from api.db import get_session
from api.models import UploadLog
from api.schemas import HashtagSuggestions, UploadLogDetail, UploadLogListItem

router = APIRouter(prefix="/api/logs", tags=["logs"])

_HASHTAG_RE = re.compile(r"#(\w+)", re.UNICODE)


@router.get("/hashtags/suggestions", response_model=HashtagSuggestions)
def suggest_hashtags(limit: int = Query(default=12, le=50), session: Session = Depends(get_session)):
    """Local-only suggestions: hashtags pulled from this account's own past
    captions, ranked by how often they've been used — successful ones first.
    No external/trending-data call, so there's nothing to keep in sync."""
    rows = session.exec(
        select(UploadLog.title, UploadLog.status).order_by(UploadLog.created_at.desc()).limit(500)
    ).all()
    counts: Counter[str] = Counter()
    for title, status in rows:
        weight = 2 if status == "succeeded" else 1
        for tag in _HASHTAG_RE.findall(title or ""):
            counts[tag.lower()] += weight
    top = [f"#{tag}" for tag, _ in counts.most_common(limit)]
    return HashtagSuggestions(hashtags=top)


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
