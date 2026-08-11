# Tiktok Patricker

<p align="center"><a href="README.md">English</a> | <strong>Tiếng Việt</strong></p>

<p align="center">
  <img src="docs/screenshots/upload-bulk.png" alt="Tiktok Patricker — upload hàng loạt" width="720">
</p>

<p align="center"><strong>Bảng điều khiển đăng video TikTok chạy local.</strong><br>
Đăng ngay từ trình duyệt, đẩy 1 video lên nhiều tài khoản cùng lúc, theo dõi tiến độ thật xuyên suốt quá trình, và lưu lại lịch sử đầy đủ mọi lần đăng.</p>

<p align="center">
  <img alt="Python" src="https://img.shields.io/badge/python-3.9%2B-blue">
  <img alt="Node" src="https://img.shields.io/badge/node-18%2B-339933">
  <img alt="FastAPI" src="https://img.shields.io/badge/backend-FastAPI-009688">
  <img alt="React" src="https://img.shields.io/badge/frontend-React%20%2B%20Vite-61DAFB">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-lightgrey">
</p>

---

## Đây là gì

Tiktok Patricker đăng video lên TikTok bằng cách gọi thẳng API upload nội bộ của TikTok (qua `requests`, không phải trình duyệt ảo click tay) — nên 1 lần đăng chỉ mất vài giây, không phải vài phút. Trên nền core đó là 1 web app chạy local đầy đủ: quản lý nhiều tài khoản, đăng 1 video lên nhiều tài khoản song song, lên lịch đăng sau, gắn watermark và thay nhạc nền trước khi đăng, theo dõi từng bước trong pipeline khi nó đang chạy — kèm lịch sử đầy đủ, tra cứu được, cho mọi thứ đã từng đăng.

Project vẫn giữ nguyên CLI dạng flag gốc, không đổi gì, cho ai thích dùng terminal hoặc muốn viết script.

## Ảnh minh hoạ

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

## Tính năng

- **Đăng nhanh** — gọi API trực tiếp, không phải Selenium click qua giao diện TikTok.
- **Upload hàng loạt** — chọn nhiều tài khoản, thả 1 video (hoặc dán 1 link YouTube), đăng lên tất cả cùng lúc. Video chỉ tải/gắn watermark/ghép nhạc **đúng 1 lần**, dùng chung cho mọi tài khoản, không xử lý lặp lại.
- **Upload theo hàng chờ (queue)** — thả nhiều video cho *1* tài khoản, đăng lần lượt từng cái, mỗi video có dòng tiến độ và log riêng — khỏi phải submit form nhiều lần.
- **Tiến độ thật, không phải icon xoay xoay** — mỗi lần upload stream tiến độ thật theo từng giai đoạn (đang tải, đang gắn watermark, đang truyền file, đang đăng) kèm % thật, qua Server-Sent Events.
- **Watermark** — tuỳ chọn gắn chữ watermark vào góc dưới phải trước khi đăng, áp dụng cho từng lần đăng hoặc cả batch.
- **Nhạc nền** — thả file nhạc vào `MusicDir/`, chọn 1 bài để thay audio gốc của video trước khi đăng, tự động lặp/cắt cho vừa độ dài video.
- **Chọn khung hình bìa (cover)** — kéo thanh trượt trên preview video để chọn khung hình nào làm ảnh bìa/thumbnail trên TikTok, không để TikTok tự chọn ngẫu nhiên.
- **Bản nháp (Drafts)** — lưu caption + video/link YouTube + tuỳ chọn mà chưa đăng, quay lại sau, nạp thẳng vào lại form Upload.
- **Đăng lại (Repost)** — bấm 1 nút trên 1 dòng log cũ ở trang Logs để đăng lại đúng video đó (đã giữ sẵn trong thư viện) cho cùng tài khoản hoặc tài khoản khác.
- **Gợi ý hashtag cục bộ** — chip hiện dưới ô caption, xếp hạng theo tần suất bạn đã dùng hashtag đó trong các caption trước (ưu tiên những cái đã đăng thành công) — không gọi API trending bên ngoài nào cả.
- **Lịch sử đăng đầy đủ** — mọi lần upload ngay/hàng loạt/hàng chờ (không chỉ riêng lịch hẹn) đều được ghi lại vĩnh viễn: tài khoản, trạng thái, message cuối, và *toàn bộ output* của quá trình upload, xem và lọc được ở trang Logs.
- **Trang Settings** — xem nhanh tình trạng hệ thống (ffmpeg, Node.js, scheduler có đang chạy thật không) và đặt tuỳ chọn mặc định cho lần upload sau.
- **Lên lịch đăng** — hẹn giờ đăng xa tới 10 ngày; 1 service scheduler riêng biệt poll và tự đăng, có retry khi lỗi tạm thời.
- **YouTube → TikTok** — dán link YouTube (hoặc Shorts) thay vì file local; tải bằng `yt-dlp` rồi đăng lại.
- **Giữ đúng "danh tính" trình duyệt cho từng tài khoản** — mỗi tài khoản dùng cố định 1 User-Agent xuyên suốt mọi lần đăng thay vì random mỗi lần, giống hành vi của 1 phiên đăng nhập thật.
- **2 cách đăng nhập** — CLI gốc (mở cửa sổ Chrome thật để bạn đăng nhập tay), hoặc đăng nhập qua trình duyệt ảo (noVNC) ngay trên web UI, dành cho máy không có màn hình. Luồng CLI còn hỗ trợ phiên giả lập điện thoại (`-m`) — xem [Tính năng Beta](#tính-năng-beta--thử-nghiệm).
- **Thư viện video** — xem toàn bộ file trong `VideosDirPath/` kèm thumbnail và thời lượng thật (qua `ffmpeg`/`ffprobe`), bấm để xem trước.
- **Hashtag & mention hoạt động thật** — `#tag` và `@user` trong caption được gửi thành thực thể TikTok thật, không phải chữ thường.
- **Giao diện responsive** — dùng được tới màn hình điện thoại, có drawer nav riêng cho mobile, không chỉ co nhỏ layout desktop.

### Tính năng Beta / thử nghiệm

Những tính năng này vẫn được đưa vào vì rất hữu ích khi chạy đúng, nhưng — khác với mọi thứ ở trên — chưa được kiểm chứng trên tài khoản TikTok thật, vì việc kiểm chứng an toàn nằm ngoài khả năng thực hiện ở đây. Chúng thất bại rõ ràng (báo lỗi cụ thể + toàn bộ output thô ở trang Logs) chứ không giả vờ thành công:

- **Đăng ảnh (photo/carousel)** — đăng 2-35 ảnh thành 1 bài đăng dạng ảnh trên TikTok. Được xây dựa theo cấu trúc của luồng upload video; API đăng ảnh thật của TikTok không có tài liệu công khai và project này chưa từng chạy thử trên tài khoản thật.
- **Thống kê bài đăng (analytics)** — sau khi đăng thành công, có 1 lệnh gọi best-effort để lấy số view/like/comment và link bài đăng công khai. Endpoint dùng ở đây là dạng phổ biến trong các tool scrape TikTok, chưa được project này xác nhận chính thức — nếu TikTok trả về khác kỳ vọng, bạn sẽ chỉ thấy "stats unavailable", không ảnh hưởng gì tới bản thân lần đăng.
- **Đăng nhập mobile-web** (`python cli.py login -n ten_tai_khoan -m`) — đăng nhập với Chrome giả lập viewport + User-Agent Android/mobile qua DevTools thay vì desktop, để TikTok phục vụ bản mobile web. Đây là 1 "danh tính" thay thế thật, kiểm chứng được — **không phải** giao thức riêng của app TikTok gốc, vốn dùng thuật toán ký (X-Gorgon/X-Khronos) biên dịch sẵn mà không thể tái tạo nếu không bắt được traffic thật từ app.

## Kiến trúc

```
                      ┌─────────────┐
                      │   webapp    │  React + Vite + Tailwind (dark, phong cách TikTok)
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
         │ uploader/   │ │(poll    │  │(Chromium   │
         │ (logic      │ │ job đến │  │ ảo để      │
         │ upload      │ │ hạn)    │  │ đăng nhập, │
         │ core)       │ │         │  │ tuỳ chọn)  │
         └─────────────┘ └────────┘  └────────────┘
```

- **`tiktok_uploader/`** — phần core: đăng nhập, lưu cookie, luồng đăng video thật lên TikTok (tạo project → truyền video theo chunk → publish), tải YouTube qua `yt-dlp`, và helper Node.js `tiktok-signature` tính chữ ký request cho TikTok.
- **`api/`** — service FastAPI phục vụ web UI. Upload ngay chạy dưới dạng job nền (không chặn request HTTP) để 1 lần tải YouTube chậm hoặc 1 batch lớn không làm timeout request; tiến độ stream qua SSE, mỗi job ghi 1 dòng vĩnh viễn vào bảng upload-logs (output được cô lập theo từng thread, kể cả khi chạy bulk song song).
- **`scheduler/`** — 1 worker poll nhỏ, tách riêng khỏi process API, nhận các dòng `ScheduledUpload` đã tới hạn và chạy qua đúng core uploader; ghi heartbeat để trang Settings biết nó có đang sống thật không.
- **`novnc/`** — container tuỳ chọn chạy Chromium thật đằng sau noVNC để đăng nhập qua trình duyệt thay vì cửa sổ Chrome local. Cần Docker; luồng đăng nhập CLI/local vẫn chạy được mà không cần.
- **`webapp/`** — chính là bảng điều khiển.

## Yêu cầu hệ thống

| Yêu cầu | Vì sao | Kiểm tra |
|---|---|---|
| **Python 3.9+** | Core uploader, API, scheduler | `python3 --version` |
| **Node.js 18+** | Sinh chữ ký TikTok, build web UI | `node --version` |
| **Google Chrome** | Luồng đăng nhập CLI/local (mở cửa sổ thật) | bản gần đây bất kỳ |
| **ffmpeg** | Ghép audio khi tải YouTube, tạo thumbnail video, gắn watermark, ghép nhạc | `ffmpeg -version` |
| **Docker** *(tuỳ chọn)* | Chỉ cần cho đăng nhập noVNC trong trình duyệt và chạy toàn bộ stack bằng `docker-compose up` | `docker --version` |

Trên macOS: `brew install ffmpeg`. Trên Debian/Ubuntu: `apt install ffmpeg`.

## Bắt đầu

### Cách A — chạy tất cả bằng Docker

```bash
git clone https://github.com/patricktheoriginal/TikTok-Patricker.git
cd TikTok-Patricker
docker compose up --build
```

Lệnh này dựng API (`:8000`), scheduler, container đăng nhập noVNC, và web app (`:3000`) cùng lúc.

### Cách B — chạy local (không cần Docker)

```bash
git clone https://github.com/patricktheoriginal/TikTok-Patricker.git
cd TikTok-Patricker

# Phần Python
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# Phần Node (helper chữ ký TikTok)
cd tiktok_uploader/tiktok-signature && npm install && cd ../..

# Web app
cd webapp && npm install && cd ..

cp .env.example .env
mkdir -p CookiesDir VideosDirPath MusicDir data
```

Chạy API:

```bash
uvicorn api.main:app --host 127.0.0.1 --port 8000
```

Chạy web app (dev server, tự proxy `/api` sang `:8000`):

```bash
cd webapp && npm run dev
```

Chạy scheduler nếu muốn các bài đã lên lịch thật sự được đăng (cũng để Settings hiện nó đang sống):

```bash
python3 -m scheduler.main
```

Mở `http://localhost:5173`.

Lưu ý: không có Docker thì nút "Add via browser" (noVNC) sẽ không dùng được — dùng đăng nhập CLI bên dưới thay thế, sau đó bấm **Import from disk** ở trang Accounts để đưa vào web UI.

## Cách dùng

### 1. Đăng nhập

```bash
python3 cli.py login -n ten_tai_khoan
# hoặc, dùng phiên mobile-web (Beta) thay vì desktop:
python3 cli.py login -n ten_tai_khoan -m
```

Mở 1 cửa sổ Chrome thật (giả lập mobile nếu dùng `-m`). Đăng nhập TikTok bằng tay; session được tự động lưu lại khi phát hiện đăng nhập thành công.

### 2. Upload — qua CLI

```bash
python3 cli.py upload --user ten_tai_khoan -v "video.mp4" -t "Caption của tôi #fyp"
# hoặc từ link YouTube
python3 cli.py upload --user ten_tai_khoan -yt "https://www.youtube.com/shorts/xxxx" -t "Caption của tôi"
```

| Flag | Mô tả | Mặc định |
|---|---|---|
| `-u` / `--user` | Tên tài khoản đã lưu | *bắt buộc* |
| `-v` / `--video` | Đường dẫn video local | — |
| `-yt` / `--youtube` | Link YouTube để tải về | — |
| `-t` / `--title` | Caption (tối đa 2200 ký tự) | *bắt buộc* |
| `-sc` / `--schedule` | Số giây tính từ hiện tại (tối thiểu 900, tối đa 864000) | `0` (đăng ngay) |
| `-vi` / `--visibility` | `0` = công khai, `1` = riêng tư | `0` |
| `-ct` / `--comment` | Cho phép bình luận | `1` |
| `-d` / `--duet` | Cho phép duet | `0` |
| `-st` / `--stitch` | Cho phép stitch | `0` |
| `-p` / `--proxy` | URL proxy HTTP | — |

### 3. Upload — qua web UI

Vào trang **Upload**. Chọn tài khoản, thả video hoặc dán link YouTube, viết caption, tuỳ chọn thêm watermark/nhạc nền hoặc lên lịch — bấm **Upload now**. Tiến độ hiện trực tiếp ngay bên dưới form.

Muốn đăng cùng 1 clip lên nhiều tài khoản, bật **Bulk mode**, chọn bao nhiêu tài khoản tuỳ ý rồi submit — mỗi tài khoản có dòng tiến độ riêng, video nguồn chỉ được tải/gắn watermark/ghép nhạc đúng 1 lần.

Mọi lần thử (bulk hay không) đều xuất hiện ở trang **Logs** sau đó, kèm toàn bộ output thô từ uploader — hữu ích để biết *vì sao* thất bại mà không cần đào log server.

### 4. Settings

Trang **Settings** hiện `ffmpeg`, Node.js, và process scheduler có đang thật sự khả dụng/sống hay không, và cho phép đặt tuỳ chọn upload mặc định (comment/duet/stitch, quyền riêng tư, chữ watermark) để tự điền sẵn vào form Upload lần sau.

## Cấu hình

`config.txt` ở gốc repo:

| Setting | Mô tả | Mặc định |
|---|---|---|
| `COOKIES_DIR` | Nơi lưu cookie session | `./CookiesDir` |
| `VIDEOS_DIR` | Nơi lưu file video | `./VideosDirPath` |
| `MUSIC_DIR` | Nơi lưu track nhạc nền | `./MusicDir` |
| `IMAGEMAGICK_FONT` / `_SIZE` / `_FOREGROUND_COLOR` / `_BACKGROUND_COLOR` | Cấu hình overlay chữ kiểu cũ (CLI `Video.createVideo`) | — |
| `LANG` | Ngôn ngữ ưu tiên | `en` |

`.env` (copy từ `.env.example`) chứa URL đăng nhập TikTok và, cho các service Docker/API/scheduler, cổng cùng chu kỳ poll — xem chú thích trong `.env.example`.

## Cấu trúc project

```
Tiktok-Patricker/
├── cli.py                     # Entry point CLI
├── config.txt                 # Cấu hình app
├── api/                       # Backend FastAPI
│   ├── main.py
│   ├── models.py                accounts, schedules, upload logs, drafts, settings, login sessions
│   ├── routers/                 accounts, uploads, drafts, photo (Beta), schedules, logs, settings, videos, music, login
│   └── services/                 job progress, output capture, watermark, ghép nhạc,
│                                  thumbnail, adapter tiktok/youtube
├── webapp/                    # Control panel React + Vite + Tailwind
├── scheduler/                 # Worker poll cho upload đã lên lịch
├── novnc/                     # Container đăng nhập trong trình duyệt (tuỳ chọn)
├── tiktok_uploader/           # Logic upload/login core
│   └── tiktok-signature/        Sinh chữ ký bằng Node.js
├── CookiesDir/                 (git-ignored — cookie session)
├── VideosDirPath/               (git-ignored — file video)
└── MusicDir/                    (git-ignored — track nhạc nền)
```

## Ghi chú

- Tool này gọi thẳng endpoint web nội bộ (chưa công bố chính thức) của TikTok, không phải API chính thức — hành vi có thể thay đổi, và cơ chế phát hiện tự động hoá của TikTok vẫn áp dụng. Giãn cách các lần đăng, tránh đăng dồn dập; đăng dồn dập từ 1 session mới là thứ kích hoạt việc bị chặn, không phải bản thân tool.
- Chất lượng tải YouTube bị giới hạn bởi những gì YouTube hiện cho phép khi không có PO token (yêu cầu chống bot mới của họ) — thường chỉ 360p dù video gốc có độ phân giải cao hơn. Bộ tải đã thử mọi client khả dụng để lấy chất lượng tốt nhất có thể; muốn cao hơn cần chạy thêm 1 service mint PO token riêng, không có sẵn trong repo này.
- `CookiesDir/`, `MusicDir/`, `.env`, và database SQLite local đều bị git-ignore có chủ đích — chúng chứa thông tin đăng nhập phiên thật hoặc file bạn có thể không có quyền phân phối lại. Đừng bao giờ commit chúng.
