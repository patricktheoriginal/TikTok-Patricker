"""Saved-for-later uploads. A draft has no video bytes of its own for the
'library' source type — it just points at a filename already in
VideosDirPath/ (see api/services/video_library.py), which is how a freshly
dropped file becomes draftable: save it to the library first (POST
/api/videos), then create the draft against that name.

Promoting a draft to an actual upload is just the frontend calling the normal
/api/uploads/library or /api/uploads/youtube endpoint with the draft's saved
fields — no separate "promote" endpoint needed.
"""
from __future__ import annotations

import json
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from api.db import get_session, now_utc
from api.models import UploadDraft
from api.schemas import DraftCreate, DraftRead
from api.services import video_library

router = APIRouter(prefix="/api/drafts", tags=["drafts"])


@router.get("", response_model=List[DraftRead])
def list_drafts(session: Session = Depends(get_session)):
    return session.exec(select(UploadDraft).order_by(UploadDraft.updated_at.desc())).all()


@router.get("/{draft_id}", response_model=DraftRead)
def get_draft(draft_id: int, session: Session = Depends(get_session)):
    row = session.get(UploadDraft, draft_id)
    if not row:
        raise HTTPException(status_code=404, detail="draft not found")
    return row


@router.post("", response_model=DraftRead, status_code=201)
def create_draft(payload: DraftCreate, session: Session = Depends(get_session)):
    if payload.source_type == "library":
        video_library.safe_path(payload.source_ref)  # 404s if it doesn't exist
    row = UploadDraft(
        username=payload.username,
        title=payload.title,
        source_type=payload.source_type,
        source_ref=payload.source_ref,
        options_json=json.dumps(payload.options.model_dump()),
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


@router.delete("/{draft_id}", status_code=204)
def delete_draft(draft_id: int, session: Session = Depends(get_session)):
    row = session.get(UploadDraft, draft_id)
    if not row:
        raise HTTPException(status_code=404, detail="draft not found")
    session.delete(row)
    session.commit()
