# Tiktok Patricker

<p align="center">
  <img src="docs/screenshots/upload-bulk.png" alt="Tiktok Patricker — bulk upload" width="720">
</p>

<p align="center"><strong>A local-first TikTok upload control panel.</strong><br>
Upload straight from the browser, push one video to many accounts at once, watch real progress the whole way through, and keep a full history of every attempt.</p>

<p align="center">
  <img alt="Python" src="https://img.shields.io/badge/python-3.9%2B-blue">
  <img alt="Node" src="https://img.shields.io/badge/node-18%2B-339933">
  <img alt="FastAPI" src="https://img.shields.io/badge/backend-FastAPI-009688">
  <img alt="React" src="https://img.shields.io/badge/frontend-React%20%2B%20Vite-61DAFB">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-lightgrey">
</p>

---

## What this is

Tiktok Patricker uploads videos to TikTok by talking directly to TikTok's own web upload API (via `requests`, not a headless browser doing clicks) — so a single upload takes seconds, not minutes. On top of that core uploader sits a full local web app: manage multiple accounts, upload one video to several accounts in parallel, schedule posts for later, watermark clips and swap in background music before they go out, and watch every step of the pipeline as it happens — with a permanent, searchable log of everything that's ever been posted.

It also still ships the original flag-based CLI, unchanged, for anyone who prefers the terminal or wants to script it.

## Screenshots

| Accounts | Upload (bulk mode) |
|---|---|
| ![Accounts](docs/screenshots/accounts.png) | ![Bulk upload](docs/screenshots/upload-bulk.png) |

| Logs | Settings |
|---|---|
| ![Logs](docs/screenshots/logs.png) | ![Settings](docs/screenshots/settings.png) |

| Videos | Schedules | Browser login |
|---|---|---|
| ![Videos](docs/screenshots/videos.png) | ![Schedules](docs/screenshots/schedules.png) | ![Browser login](docs/screenshots/login.png) |

---

## Features

- **Fast uploads** — direct API calls, no Selenium clicking through the TikTok UI.
- **Bulk upload** — pick several accounts, drop one video (or paste one YouTube link), post to all of them. The video is only downloaded/watermarked/scored with music **once** and shared across accounts, not re-processed per account.
- **Live progress, not a spinner** — every upload streams real stage-by-stage progress (downloading, watermarking, transferring, publishing) with an actual percentage, over Server-Sent Events.
- **Watermarking** — optionally burn a text watermark into the bottom-right corner before upload, per upload or per batch.
- **Background music** — drop audio files into `MusicDir/` and pick one to replace a clip's original audio track before it goes out, looped/trimmed to fit.
- **Full upload history** — every immediate/bulk upload (not just scheduled ones) is logged permanently: account, status, final message, and the *complete captured output* of the underlying uploader, browsable and filterable on the Logs page.
- **Settings page** — at-a-glance system health (ffmpeg, Node.js, whether the scheduler process is actually alive) and default upload options that pre-fill the Upload form.
- **Scheduling** — queue an upload for up to 10 days out; a separate scheduler service polls and posts it, with retry on transient failure.
- **YouTube → TikTok** — paste a YouTube (or Shorts) URL instead of a local file; it's downloaded via `yt-dlp` and re-uploaded.
- **Multi-account session hygiene** — each account keeps a stable browser fingerprint (User-Agent) across every upload instead of randomizing per request, which is what real sessions look like.
- **Two ways to log in** — the original CLI flow (opens a real Chrome window you log into by hand), or an in-browser virtual-machine login (noVNC) from the web UI, for boxes without a local display.
- **Video library** — browse everything in `VideosDirPath/` with real thumbnails and durations (via `ffmpeg`/`ffprobe`), click to preview.
- **Hashtags & mentions that actually work** — `#tag` and `@user` in captions are sent as real TikTok entities, not plain text.
- **Responsive UI** — the control panel works down to phone-width, with a proper off-canvas nav drawer, not just a squished desktop layout.

## Architecture

```
                      ┌─────────────┐
                      │   webapp    │  React + Vite + Tailwind (dark, TikTok-styled)
                      └──────┬──────┘
                             │ REST + SSE
                      ┌──────▼──────┐
   CLI ──────────────▶│     api     │  FastAPI + SQLite (SQLModel)
 (cli.py)              └──────┬──────┘
                             │
                ┌────────────┼─────────────┐
                │            │             │
         ┌──────▼─────┐ ┌───▼────┐  ┌─────▼─────┐
         │ tiktok_     │ │scheduler│  │   novnc    │
         │ uploader/   │ │(polls   │  │(virtual    │
         │ (core       │ │ due     │  │ Chromium   │
         │ upload      │ │ jobs)   │  │ login,     │
         │ logic)      │ │         │  │ optional)  │
         └─────────────┘ └────────┘  └────────────┘
```

- **`tiktok_uploader/`** — the core: login, cookie storage, the actual TikTok upload flow (project creation → chunked video transfer → publish), YouTube resolution via `yt-dlp`, and the Node.js `tiktok-signature` helper that computes TikTok's request signatures.
- **`api/`** — FastAPI service backing the web UI. Immediate uploads run as background jobs (not blocking HTTP requests) so a slow YouTube download or a big batch doesn't time out a request; progress streams back over SSE, and every job writes a permanent row to the upload-logs table (with thread-isolated captured output, even for concurrent bulk jobs).
- **`scheduler/`** — a small polling worker, separate from the API process, that claims due `ScheduledUpload` rows and runs them through the same core uploader; writes a heartbeat the Settings page reads to show whether it's actually alive.
- **`novnc/`** — an optional container that runs a real Chromium instance behind noVNC so you can log in through the browser instead of a local Chrome window. Needs Docker; the CLI/local login flow works without it.
- **`webapp/`** — the control panel itself.

## Prerequisites

| Requirement | Why | Check |
|---|---|---|
| **Python 3.9+** | Core uploader, API, scheduler | `python3 --version` |
| **Node.js 18+** | TikTok signature generation, web UI build | `node --version` |
| **Google Chrome** | CLI/local login flow (opens a real window) | any recent version |
| **ffmpeg** | Audio-track merging on YouTube downloads, video thumbnails, watermarking, music mixing | `ffmpeg -version` |
| **Docker** *(optional)* | Only needed for the noVNC in-browser login and the one-command full-stack `docker-compose up` | `docker --version` |

On macOS: `brew install ffmpeg`. On Debian/Ubuntu: `apt install ffmpeg`.

## Getting started

### Option A — run everything with Docker

```bash
git clone https://github.com/patricktheoriginal/TikTok-Patricker.git
cd TikTok-Patricker
docker compose up --build
```

This brings up the API (`:8000`), scheduler, noVNC login container, and the web app (`:3000`) together.

### Option B — run locally (no Docker)

```bash
git clone https://github.com/patricktheoriginal/TikTok-Patricker.git
cd TikTok-Patricker

# Python side
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# Node side (TikTok signature helper)
cd tiktok_uploader/tiktok-signature && npm install && cd ../..

# Web app
cd webapp && npm install && cd ..

cp .env.example .env
mkdir -p CookiesDir VideosDirPath MusicDir data
```

Run the API:

```bash
uvicorn api.main:app --host 127.0.0.1 --port 8000
```

Run the web app (dev server, proxies `/api` to `:8000`):

```bash
cd webapp && npm run dev
```

Run the scheduler if you want scheduled posts to actually fire (also lets Settings show it as alive):

```bash
python3 -m scheduler.main
```

Open `http://localhost:5173`.

Note: without Docker, the "Add via browser" (noVNC) login option won't work — use the CLI login below instead, then click **Import from disk** on the Accounts page to pull it into the web UI.

## Usage

### 1. Log in

```bash
python3 cli.py login -n my_account
```

Opens a real Chrome window. Log into TikTok by hand; the session is captured and saved automatically once detected.

### 2. Upload — CLI

```bash
python3 cli.py upload --user my_account -v "video.mp4" -t "My caption #fyp"
# or from a YouTube link
python3 cli.py upload --user my_account -yt "https://www.youtube.com/shorts/xxxx" -t "My caption"
```

| Flag | Description | Default |
|---|---|---|
| `-u` / `--user` | Saved account name | *required* |
| `-v` / `--video` | Path to local video | — |
| `-yt` / `--youtube` | YouTube URL to download from | — |
| `-t` / `--title` | Caption (max 2200 chars) | *required* |
| `-sc` / `--schedule` | Seconds from now (min 900, max 864000) | `0` (immediate) |
| `-vi` / `--visibility` | `0` = public, `1` = private | `0` |
| `-ct` / `--comment` | Allow comments | `1` |
| `-d` / `--duet` | Allow duet | `0` |
| `-st` / `--stitch` | Allow stitch | `0` |
| `-p` / `--proxy` | HTTP proxy URL | — |

### 3. Upload — web UI

Go to **Upload**. Pick an account, drop a video or paste a YouTube URL, write a caption, optionally add a watermark or background music, or schedule it — hit **Upload now**. Progress streams live below the form.

For posting the same clip to several accounts, flip **Bulk mode** on, pick as many accounts as you want, and submit — each account gets its own progress row, the source video is only fetched/watermarked/scored once.

Every attempt (bulk or not) shows up on the **Logs** page afterward, including the full raw output from the uploader — useful for figuring out *why* something failed without digging through server logs.

### 4. Settings

The **Settings** page shows whether `ffmpeg`, Node.js, and the scheduler process are actually available/alive, and lets you set default upload options (comment/duet/stitch, visibility, watermark text) that pre-fill the Upload form next time.

## Configuration

`config.txt` at the repo root:

| Setting | Description | Default |
|---|---|---|
| `COOKIES_DIR` | Session cookie storage | `./CookiesDir` |
| `VIDEOS_DIR` | Video file storage | `./VideosDirPath` |
| `MUSIC_DIR` | Background-music track storage | `./MusicDir` |
| `IMAGEMAGICK_FONT` / `_SIZE` / `_FOREGROUND_COLOR` / `_BACKGROUND_COLOR` | Legacy text-overlay settings (CLI `Video.createVideo`) | — |
| `LANG` | Language preference | `en` |

`.env` (copied from `.env.example`) holds the TikTok login URL and, for the Docker/API/scheduler services, ports and poll intervals — see the comments in `.env.example`.

## Project structure

```
Tiktok-Patricker/
├── cli.py                     # CLI entry point
├── config.txt                 # App configuration
├── api/                       # FastAPI backend
│   ├── main.py
│   ├── models.py                accounts, schedules, upload logs, settings, login sessions
│   ├── routers/                 accounts, uploads, schedules, logs, settings, videos, music, login
│   └── services/                 job progress, output capture, watermarking, music mixing,
│                                  thumbnails, tiktok/youtube adapters
├── webapp/                    # React + Vite + Tailwind control panel
├── scheduler/                 # Polling worker for scheduled uploads
├── novnc/                     # Optional in-browser login container
├── tiktok_uploader/           # Core upload/login logic
│   └── tiktok-signature/        Node.js signature generation
├── CookiesDir/                 (git-ignored — session cookies)
├── VideosDirPath/               (git-ignored — video files)
└── MusicDir/                    (git-ignored — background-music tracks)
```

## Notes

- This talks to TikTok's undocumented web endpoints, not an official API — behavior can change, and TikTok's own automation detection applies. Space out uploads and avoid rapid bursts; sustained bursts from a single session are what trigger it, not the tool itself.
- YouTube download quality is capped by what YouTube currently allows without a PO token (their newer anti-bot requirement) — often 360p for a given video regardless of its real resolution. The downloader already tries every available client to get the best it can; going higher would mean running a separate PO-token-minting service, which isn't included here.
- `CookiesDir/`, `MusicDir/`, `.env`, and the local SQLite database are git-ignored on purpose — they hold live session credentials or files you may not have redistribution rights to. Never commit them.

## License

MIT — see [LICENSE](LICENSE). Originally forked from [makiisthenes/TiktokAutoUploader](https://github.com/makiisthenes/TiktokAutoUploader).
