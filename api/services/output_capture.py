"""Captures the plain `print()` output of tiktok_uploader/yt-dlp for the
upload logs table, without a big refactor of every `print()` call in that
package into a logger.

`sys.stdout` is process-global, but upload jobs (especially bulk ones) run
concurrently on separate threads — a naive `contextlib.redirect_stdout`
would let one job's prints leak into another's log. `_ThreadLocalTee`
routes each write() to whichever buffer (if any) is registered for the
*current thread*, falling back to the real stdout so nothing is lost when
no job is capturing.
"""
from __future__ import annotations

import contextlib
import io
import sys
import threading


class _ThreadLocalTee:
    _local = threading.local()

    def __init__(self, real):
        self._real = real

    def write(self, s: str) -> int:
        buf = getattr(self._local, "buf", None)
        if buf is not None:
            buf.write(s)
        return self._real.write(s)

    def flush(self) -> None:
        self._real.flush()

    def isatty(self) -> bool:
        return False


def _install() -> None:
    if not isinstance(sys.stdout, _ThreadLocalTee):
        sys.stdout = _ThreadLocalTee(sys.stdout)


@contextlib.contextmanager
def capture():
    """Yields an io.StringIO that collects this thread's print() output for
    the duration of the `with` block (also still goes to the real stdout)."""
    _install()
    buf = io.StringIO()
    _ThreadLocalTee._local.buf = buf
    try:
        yield buf
    finally:
        _ThreadLocalTee._local.buf = None
