import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Videos, VideoFile } from "../api/client";
import { Film, Play, X } from "lucide-react";
import { Skeleton } from "../components/Skeleton";

function fmtDuration(s: number | null): string {
  if (s === null) return "—";
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

export default function VideosPage() {
  const { data, isLoading } = useQuery({ queryKey: ["videos"], queryFn: Videos.list });
  const [preview, setPreview] = useState<VideoFile | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black tracking-tight text-white">Videos</h2>
        <p className="text-sm text-tiktok-muted mt-1">
          Files in <code className="text-cyan-400">VideosDirPath/</code> on the shared volume.
        </p>
      </div>

      {isLoading && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[9/16] rounded-xl" />
          ))}
        </div>
      )}

      {!isLoading && data && data.length === 0 && (
        <div className="card text-center py-16 text-tiktok-muted">
          <Film className="mx-auto mb-2 opacity-40" size={28} />
          No videos.
        </div>
      )}

      {!isLoading && data && data.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
          {data.map(v => (
            <button
              key={v.name}
              onClick={() => setPreview(v)}
              className="group relative aspect-[9/16] rounded-xl overflow-hidden border border-tiktok-border bg-tiktok-panel2 text-left"
            >
              <img
                src={Videos.thumbnailUrl(v.name)}
                alt={v.name}
                className="absolute inset-0 h-full w-full object-cover"
                onError={e => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/0 to-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <Play className="text-white drop-shadow" size={32} fill="white" />
              </div>
              <div className="absolute bottom-0 inset-x-0 p-2 bg-gradient-to-t from-black/90 to-transparent">
                <p className="text-xs font-medium text-white truncate">{v.name}</p>
                <div className="flex items-center justify-between text-[11px] text-tiktok-muted mt-0.5">
                  <span>{fmtDuration(v.duration_seconds)}</span>
                  <span>{(v.size_bytes / 1024 / 1024).toFixed(1)} MB</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {preview && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-8"
          onClick={() => setPreview(null)}
        >
          <div className="relative max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <button
              className="absolute -top-10 right-0 text-white/70 hover:text-white"
              onClick={() => setPreview(null)}
            >
              <X size={24} />
            </button>
            <video
              src={Videos.streamUrl(preview.name)}
              controls
              autoPlay
              className="w-full rounded-xl border border-tiktok-border bg-black"
            />
            <p className="text-sm text-white mt-2 font-medium">{preview.name}</p>
            <p className="text-xs text-tiktok-muted">
              {fmtDuration(preview.duration_seconds)} · {(preview.size_bytes / 1024 / 1024).toFixed(1)} MB ·{" "}
              {new Date(preview.modified_at).toLocaleString()}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
