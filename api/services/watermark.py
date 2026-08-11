"""Burns a text watermark into a video's bottom-right corner.

Uses Pillow to render the text onto a transparent PNG, then ffmpeg's
`overlay` filter to composite it — deliberately not ffmpeg's `drawtext`
filter, since that needs libfreetype/fontconfig baked into the ffmpeg build
and Homebrew's default `ffmpeg` formula ships without them (drawtext raises
"No such filter" there). Pillow is already a project dependency, so this
works with the plain Homebrew build.

Applied once before upload — for bulk jobs that means once for the whole
batch, not once per account, since every account shares the same source
file already.
"""
from __future__ import annotations

import os
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

_FONT_CANDIDATES = [
    "/System/Library/Fonts/Helvetica.ttc",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]


def _load_font(size: int) -> ImageFont.FreeTypeFont:
    for path in _FONT_CANDIDATES:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def _render_watermark_png(text: str, font_size: int = 34) -> str:
    """Renders white text on a semi-transparent black pill onto a
    transparently-backed PNG sized to fit, and returns its temp file path."""
    font = _load_font(font_size)
    pad_x, pad_y = 20, 12
    # Measure text with a scratch image first.
    scratch = Image.new("RGBA", (1, 1))
    bbox = ImageDraw.Draw(scratch).textbbox((0, 0), text, font=font)
    text_w, text_h = bbox[2] - bbox[0], bbox[3] - bbox[1]
    img = Image.new("RGBA", (text_w + pad_x * 2, text_h + pad_y * 2), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle(
        [0, 0, img.width - 1, img.height - 1], radius=10, fill=(0, 0, 0, 110)
    )
    draw.text((pad_x - bbox[0], pad_y - bbox[1]), text, font=font, fill=(255, 255, 255, 255))
    fd, path = tempfile.mkstemp(suffix=".png")
    os.close(fd)
    img.save(path)
    return path


def apply_watermark(input_path: str, text: str) -> str:
    """Returns a new temp video file path with `text` composited into the
    bottom-right corner. Caller owns cleanup of both the input and the
    returned path."""
    suffix = os.path.splitext(input_path)[1] or ".mp4"
    fd, output_path = tempfile.mkstemp(suffix=suffix)
    os.close(fd)
    png_path = _render_watermark_png(text)
    try:
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", input_path, "-i", png_path,
                "-filter_complex", "overlay=W-w-24:H-h-48",
                "-codec:a", "copy", output_path,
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
        raise RuntimeError(f"watermark failed: {detail}") from e
    finally:
        try:
            os.unlink(png_path)
        except OSError:
            pass
    return output_path
