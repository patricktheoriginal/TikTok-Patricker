from .Config import Config

from moviepy.editor import *
from moviepy.editor import VideoFileClip, AudioFileClip
import yt_dlp
import time, os

class Video:
    def __init__(self, source_ref, video_text, progress_cb=None):
        self.config = Config.get()
        self.source_ref = source_ref
        self.video_text = video_text
        self.progress_cb = progress_cb

        self.source_ref = self.downloadIfYoutubeURL()
        # Wait until self.source_ref is found in the file system.
        while not os.path.isfile(self.source_ref):
            time.sleep(1)

        self.clip = VideoFileClip(self.source_ref)


    def crop(self, start_time, end_time, saveFile=False):
        if end_time > self.clip.duration:
            end_time = self.clip.duration
        save_path = os.path.join(os.getcwd(), self.config.videos_dir, "processed") + ".mp4"
        self.clip = self.clip.subclip(t_start=start_time, t_end=end_time)
        if saveFile:
            self.clip.write_videofile(save_path)
        return self.clip


    def createVideo(self):
        self.clip = self.clip.resize(width=1080)
        base_clip = ColorClip(size=(1080, 1920), color=[10, 10, 10], duration=self.clip.duration)
        bottom_meme_pos = 960 + (((1080 / self.clip.size[0]) * (self.clip.size[1])) / 2) + -20
        if self.video_text:
            try:
                meme_overlay = TextClip(txt=self.video_text, bg_color=self.config.imagemagick_text_background_color, color=self.config.imagemagick_text_foreground_color, size=(900, None), kerning=-1,
                            method="caption", font=self.config.imagemagick_font, fontsize=self.config.imagemagick_font_size, align="center")
            except OSError as e:
                print("Please make sure that you have ImageMagick is not installed on your computer, or (for Windows users) that you didn't specify the path to the ImageMagick binary in file conf.py, or that the path you specified is incorrect")
                print("https://imagemagick.org/script/download.php#windows")
                print(e)
                exit()
            meme_overlay = meme_overlay.set_duration(self.clip.duration)
            self.clip = CompositeVideoClip([base_clip, self.clip.set_position(("center", "center")),
                                            meme_overlay.set_position(("center", bottom_meme_pos))])
            # Continue normal flow.

        dir = os.path.join(self.config.post_processing_video_path, "post-processed")+".mp4"
        self.clip.write_videofile(dir, fps=24)
        return dir, self.clip


    def is_valid_file_format(self):
        if not self.source_ref.endswith('.mp4') and not self.source_ref.endswith('.webm'):
            exit(f"File: {self.source_ref} has wrong file extension. Must be .mp4 or .webm.")

    def get_youtube_video(self, max_res=True):
        url = self.source_ref
        output_path = os.path.join(os.getcwd(), Config.get().videos_dir, "pre-processed.mp4")

        def _hook(d):
            if not self.progress_cb:
                return
            if d.get("status") == "downloading":
                total = d.get("total_bytes") or d.get("total_bytes_estimate")
                downloaded = d.get("downloaded_bytes", 0)
                pct = round(downloaded / total * 100, 1) if total else None
                self.progress_cb("Downloading from YouTube…", pct)
            elif d.get("status") == "finished":
                self.progress_cb("Downloading from YouTube…", 100)

        ydl_opts = {
            "format": "bestvideo[ext=mp4][height<=1080]+bestaudio[ext=m4a]/best[ext=mp4][height<=1080]/best",
            "outtmpl": output_path,
            "merge_output_format": "mp4",
            "quiet": False,
            "no_warnings": False,
            # Try every client and let yt-dlp merge their format lists —
            # "web" formats get skipped under YouTube's SABR rollout, and
            # android/ios/tv formats above ~360p require a PO token we don't
            # provide, so today's real ceiling is whatever's left after all
            # of those get filtered out (often 360p). Listing all four
            # maximizes the chance a given video has *something* higher
            # available without one; it isn't a guarantee of 1080p.
            "extractor_args": {"youtube": {"player_client": ["web", "android", "ios", "tv"]}},
            # outtmpl is a fixed filename (not per-video), so without this
            # yt-dlp sees the old file, skips the download, and every
            # "new" URL silently reuses whatever video downloaded first.
            "overwrites": True,
            "progress_hooks": [_hook],
        }
        print("Starting Download for Video...")
        if self.progress_cb:
            self.progress_cb("Downloading from YouTube…", 0)
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            ydl.download([url])
        return output_path

    _YT_DOMAINS = [
        "http://youtu.be/", "https://youtu.be/", "http://youtube.com/", "https://youtube.com/",
        "https://m.youtube.com/", "http://www.youtube.com/", "https://www.youtube.com/"
    ]

    def downloadIfYoutubeURL(self):
            if any(ext in self.source_ref for ext in Video._YT_DOMAINS):
                print("Detected Youtube Video...")
                video_dir = self.get_youtube_video()
                return video_dir
            return self.source_ref
