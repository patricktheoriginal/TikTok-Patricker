"""ffmpeg/ffprobe-backed thumbnail + duration lookup for files in VideosDirPath.

Thumbnails are generated on first request and cached next to the source
file (in a hidden `.thumbnails/` subdir) so repeat page loads don't re-spawn
ffmpeg. Duration is read via ffprobe and not cached — it's a cheap metadata
read, not a re-encode.
"""
from __future__ import annotations

import json
import os
import subprocess
from typing import Optional

_THUMB_SUBDIR = ".thumbnails"


def _thumb_dir(videos_dir: str) -> str:
    d = os.path.join(videos_dir, _THUMB_SUBDIR)
    os.makedirs(d, exist_ok=True)
    return d


def thumbnail_path(videos_dir: str, name: str) -> str:
    return os.path.join(_thumb_dir(videos_dir), f"{name}.jpg")


def ensure_thumbnail(videos_dir: str, name: str) -> Optional[str]:
    """Returns the path to a cached JPEG thumbnail, generating it if needed.
    Returns None if ffmpeg is unavailable or extraction fails (caller falls
    back to a placeholder icon rather than erroring the whole page)."""
    src = os.path.join(videos_dir, name)
    out = thumbnail_path(videos_dir, name)
    if os.path.exists(out) and os.path.getmtime(out) >= os.path.getmtime(src):
        return out
    try:
        subprocess.run(
            [
                "ffmpeg", "-y", "-ss", "0.5", "-i", src,
                "-frames:v", "1", "-vf", "scale=480:-2",
                "-q:v", "4", out,
            ],
            check=True,
            capture_output=True,
            timeout=20,
        )
        return out
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired, FileNotFoundError):
        return None


def probe_duration_seconds(videos_dir: str, name: str) -> Optional[float]:
    src = os.path.join(videos_dir, name)
    try:
        r = subprocess.run(
            [
                "ffprobe", "-v", "error", "-show_entries", "format=duration",
                "-of", "json", src,
            ],
            check=True,
            capture_output=True,
            timeout=10,
            text=True,
        )
        data = json.loads(r.stdout)
        return round(float(data["format"]["duration"]), 1)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired, FileNotFoundError, KeyError, ValueError):
        return None
