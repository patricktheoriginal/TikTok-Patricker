import axios from "axios";

export const api = axios.create({
  baseURL: "/api",
  headers: { "Content-Type": "application/json" },
});

export interface Account {
  id: number;
  username: string;
  display_name: string | null;
  cookie_path: string;
  has_valid_session: boolean;
  device: "desktop" | "mobile";
  created_at: string;
  updated_at: string;
  last_used_at: string | null;
}

export interface Schedule {
  id: number;
  account_id: number;
  source_type: "local" | "youtube";
  source_ref: string;
  title: string;
  options_json: string;
  scheduled_for: string;
  status: "pending" | "running" | "succeeded" | "failed" | "cancelled";
  result_text: string | null;
  attempts: number;
  heartbeat_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VideoFile {
  name: string;
  size_bytes: number;
  modified_at: string;
  duration_seconds: number | null;
}

export const Accounts = {
  list: () => api.get<Account[]>("/accounts").then(r => r.data),
  create: (username: string, display_name?: string) =>
    api.post<Account>("/accounts", { username, display_name }).then(r => r.data),
  remove: (id: number) => api.delete(`/accounts/${id}`),
  importFromDisk: () => api.post<Account[]>("/accounts/import-from-disk").then(r => r.data),
  update: (id: number, display_name: string) =>
    api.patch<Account>(`/accounts/${id}`, { display_name }).then(r => r.data),
};

export const Schedules = {
  list: () => api.get<Schedule[]>("/schedules").then(r => r.data),
  create: (payload: unknown) => api.post<Schedule>("/schedules", payload).then(r => r.data),
  cancel: (id: number) =>
    api.patch<Schedule>(`/schedules/${id}`, { status: "cancelled" }).then(r => r.data),
  remove: (id: number) => api.delete(`/schedules/${id}`),
  retry: (id: number) =>
    api.patch<Schedule>(`/schedules/${id}`, { status: "pending" }).then(r => r.data),
};

export const Videos = {
  list: () => api.get<VideoFile[]>("/videos").then(r => r.data),
  thumbnailUrl: (name: string) => `/api/videos/${encodeURIComponent(name)}/thumbnail`,
  streamUrl: (name: string) => `/api/videos/${encodeURIComponent(name)}/stream`,
};

export interface UploadJob {
  id: string;
  status: "running" | "succeeded" | "failed";
  stage: string;
  percent: number | null;
  message: string | null;
}

export const Uploads = {
  // Two-phase progress for local files: this call reports real byte-transfer
  // % for "browser -> our server"; the returned job_id then streams "our
  // server -> TikTok" progress via jobEventsUrl.
  file: (fd: FormData, onUploadProgress?: (percent: number) => void) =>
    api.post<{ job_id: string }>("/uploads/file", fd, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: evt => {
        if (onUploadProgress && evt.total) {
          onUploadProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      },
    }).then(r => r.data),
  youtube: (payload: unknown) =>
    api.post<{ job_id: string }>("/uploads/youtube", payload).then(r => r.data),
  bulkFile: (fd: FormData, onUploadProgress?: (percent: number) => void) =>
    api.post<{ jobs: Record<string, string> }>("/uploads/bulk/file", fd, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: evt => {
        if (onUploadProgress && evt.total) {
          onUploadProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      },
    }).then(r => r.data),
  bulkYoutube: (payload: unknown) =>
    api.post<{ jobs: Record<string, string> }>("/uploads/bulk/youtube", payload).then(r => r.data),
  // Video already in the library (VideosDirPath) — no bytes to send. Backs
  // repost (Logs page) and "upload from draft".
  library: (payload: { username: string; title: string; video_name: string; options: unknown }) =>
    api.post<{ job_id: string }>("/uploads/library", payload).then(r => r.data),
  // Several local files, one account, uploaded one after another.
  queueFile: (fd: FormData, onUploadProgress?: (percent: number) => void) =>
    api.post<{ jobs: Record<string, string> }>("/uploads/queue/file", fd, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: evt => {
        if (onUploadProgress && evt.total) {
          onUploadProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      },
    }).then(r => r.data),
  jobEventsUrl: (jobId: string) => `/api/uploads/jobs/${jobId}/events`,
};

export const Photo = {
  // BETA: see tiktok_uploader/tiktok.py:upload_photo_post — unverified endpoint.
  upload: (fd: FormData) =>
    api.post<{ job_id: string }>("/photo", fd, {
      headers: { "Content-Type": "multipart/form-data" },
    }).then(r => r.data),
  jobEventsUrl: (jobId: string) => `/api/uploads/jobs/${jobId}/events`,
};

export interface Draft {
  id: number;
  username: string | null;
  title: string;
  source_type: "library" | "youtube";
  source_ref: string;
  options_json: string;
  created_at: string;
  updated_at: string;
}

export const Drafts = {
  list: () => api.get<Draft[]>("/drafts").then(r => r.data),
  get: (id: number) => api.get<Draft>(`/drafts/${id}`).then(r => r.data),
  create: (payload: {
    username?: string | null;
    title: string;
    source_type: "library" | "youtube";
    source_ref: string;
    options: unknown;
  }) => api.post<Draft>("/drafts", payload).then(r => r.data),
  remove: (id: number) => api.delete(`/drafts/${id}`),
};

export const VideoLibrary = {
  upload: (file: File) => {
    const fd = new FormData();
    fd.append("video", file);
    return api.post<VideoFile>("/videos", fd, {
      headers: { "Content-Type": "multipart/form-data" },
    }).then(r => r.data);
  },
};

export const Login = {
  start: (username: string) =>
    api.post<{ session_id: string; vnc_url: string }>("/login/browser/start", { username }).then(r => r.data),
  get: (id: string) => api.get(`/login/browser/${id}`).then(r => r.data),
  cancel: (id: string) => api.delete(`/login/browser/${id}`),
  eventStreamUrl: (id: string) => `/api/login/browser/${id}/events`,
};

export interface MusicTrack {
  name: string;
  size_bytes: number;
  modified_at: string;
}

export const Music = {
  list: () => api.get<MusicTrack[]>("/music").then(r => r.data),
};

export interface UploadLogListItem {
  id: number;
  job_id: string;
  username: string;
  source_type: "local" | "youtube" | "photo";
  source_ref: string;
  title: string;
  is_bulk: boolean;
  status: "running" | "succeeded" | "failed";
  stage: string;
  message: string | null;
  video_name: string | null;
  post_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface UploadLogDetail extends UploadLogListItem {
  output: string;
  stats_json: string | null;
}

export const Logs = {
  list: (params?: { status?: string; username?: string; limit?: number }) =>
    api.get<UploadLogListItem[]>("/logs", { params }).then(r => r.data),
  get: (id: number) => api.get<UploadLogDetail>(`/logs/${id}`).then(r => r.data),
  remove: (id: number) => api.delete(`/logs/${id}`),
  suggestHashtags: (limit = 12) =>
    api.get<{ hashtags: string[] }>("/logs/hashtags/suggestions", { params: { limit } }).then(r => r.data.hashtags),
};

export interface SystemStatus {
  ffmpeg_available: boolean;
  node_available: boolean;
  scheduler_last_seen: string | null;
  cookies_dir: string;
  videos_dir: string;
  music_dir: string;
}

export interface DefaultUploadOptions {
  allow_comment: 0 | 1;
  allow_duet: 0 | 1;
  allow_stitch: 0 | 1;
  visibility_type: 0 | 1;
  watermark_text: string | null;
  music_track: string | null;
}

export const Settings = {
  system: () => api.get<SystemStatus>("/settings/system").then(r => r.data),
  getDefaults: () => api.get<DefaultUploadOptions>("/settings/defaults").then(r => r.data),
  setDefaults: (payload: DefaultUploadOptions) =>
    api.put<DefaultUploadOptions>("/settings/defaults", payload).then(r => r.data),
};
