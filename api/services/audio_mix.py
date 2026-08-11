"""Replaces a video's audio track with a track from MusicDir/ via ffmpeg.

The music file is looped to at least the video's length and then trimmed to
match exactly (`-shortest`), so a 15-second song works fine under a
2-minute clip. Video is stream-copied (no re-encode); only audio is
transcoded to AAC, which TikTok expects anyway.
"""
from __future__ import annotations

import os
import subprocess
import tempfile


def mix_audio(video_path: str, music_path: str) -> str:
    """Returns a new temp video file path with `music_path`'s audio in place
    of the original track. Caller owns cleanup of both the input and the
    returned path."""
    suffix = os.path.splitext(video_path)[1] or ".mp4"
    fd, output_path = tempfile.mkstemp(suffix=suffix)
    os.close(fd)
    try:
        subprocess.run(
            [
                "ffmpeg", "-y",
                "-i", video_path,
                "-stream_loop", "-1", "-i", music_path,
                "-map", "0:v:0", "-map", "1:a:0",
                "-c:v", "copy", "-c:a", "aac", "-shortest",
                output_path,
            ],
            check=True,
            capture_output=True,
            timeout=180,
        )
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired, FileNotFoundError) as e:
        try:
            os.unlink(output_path)
        except OSError:
            pass
        detail = e.stderr.decode(errors="replace")[-500:] if isinstance(getattr(e, "stderr", None), bytes) else str(e)
        raise RuntimeError(f"music mix failed: {detail}") from e
    return output_path
