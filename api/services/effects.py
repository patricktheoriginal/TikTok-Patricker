"""Applies optional pre-upload video effects (watermark, background music) —
shared between the immediate-upload job runners (api/routers/uploads.py) and
the scheduler worker, so a scheduled upload gets the same treatment as an
immediate one instead of silently skipping them.
"""
from __future__ import annotations

import os
from typing import Callable, Optional

from api.services import audio_mix, music_store, watermark

ReportFn = Optional[Callable[[str, Optional[float]], None]]


def apply_effects(path: str, options: dict, report: ReportFn = None) -> tuple[str, list[str]]:
    """Applies watermark and/or background music, in that order. Returns the
    final path to upload and every intermediate temp file the caller must
    clean up (the original `path` is NOT included in that list).

    On failure, any temp file already produced by an earlier step in this
    call is cleaned up before the exception propagates — otherwise e.g. a
    successful watermark pass followed by a failing music-mix pass would
    leak the watermarked temp file forever.
    """
    current = path
    temps: list[str] = []
    try:
        wm_text = (options.get("watermark_text") or "").strip()
        if wm_text:
            if report:
                report("Adding watermark…", None)
            current = watermark.apply_watermark(current, wm_text)
            temps.append(current)

        music_name = (options.get("music_track") or "").strip()
        if music_name:
            if report:
                report("Adding music…", None)
            music_path = music_store.resolve_track_path(music_name)
            current = audio_mix.mix_audio(current, music_path)
            temps.append(current)
    except Exception:
        for p in temps:
            try:
                os.unlink(p)
            except OSError:
                pass
        raise

    return current, temps
