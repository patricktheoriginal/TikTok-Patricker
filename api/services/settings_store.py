"""Simple key/value store backed by AppSetting, for things that don't need
their own table: default upload options, the scheduler's heartbeat."""
from __future__ import annotations

from typing import Optional

from sqlmodel import Session

from api.db import engine
from api.models import AppSetting

SCHEDULER_HEARTBEAT_KEY = "scheduler_heartbeat"
DEFAULT_UPLOAD_OPTIONS_KEY = "default_upload_options"


def get(key: str) -> Optional[str]:
    with Session(engine) as s:
        row = s.get(AppSetting, key)
        return row.value if row else None


def set_(key: str, value: str) -> None:
    with Session(engine) as s:
        row = s.get(AppSetting, key)
        if row:
            row.value = value
        else:
            row = AppSetting(key=key, value=value)
        s.add(row)
        s.commit()
