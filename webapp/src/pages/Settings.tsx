import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Settings, DefaultUploadOptions } from "../api/client";
import { CheckCircle2, XCircle, Clock } from "lucide-react";
import clsx from "clsx";
import { useToast } from "../components/Toast";

function timeAgo(iso: string | null): string {
  if (!iso) return "never";
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

function StatusRow({ ok, label, detail }: { ok: boolean; label: string; detail?: string }) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-tiktok-border last:border-0">
      <span className="text-sm text-tiktok-text">{label}</span>
      <span className={clsx("flex items-center gap-1.5 text-sm font-medium", ok ? "text-emerald-400" : "text-brand-400")}>
        {ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
        {detail ?? (ok ? "OK" : "Missing")}
      </span>
    </div>
  );
}

export default function SettingsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data: system } = useQuery({ queryKey: ["settings", "system"], queryFn: Settings.system, refetchInterval: 15000 });
  const { data: defaults } = useQuery({ queryKey: ["settings", "defaults"], queryFn: Settings.getDefaults });

  const [form, setForm] = useState<DefaultUploadOptions | null>(null);
  useEffect(() => {
    if (defaults) setForm(defaults);
  }, [defaults]);

  const saveMut = useMutation({
    mutationFn: (payload: DefaultUploadOptions) => Settings.setDefaults(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["settings", "defaults"] });
      toast.push("success", "Defaults saved — new uploads will pre-fill with these.");
    },
    onError: (e: any) => toast.push("error", e?.response?.data?.detail ?? e.message),
  });

  const schedulerAlive =
    !!system?.scheduler_last_seen && Date.now() - new Date(system.scheduler_last_seen).getTime() < 90_000;

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="text-2xl font-black tracking-tight text-white">Settings</h2>
        <p className="text-sm text-tiktok-muted mt-1">System health and default upload options.</p>
      </div>

      <div className="card">
        <h3 className="text-sm font-semibold text-tiktok-muted uppercase tracking-wide mb-2">System</h3>
        {system ? (
          <>
            <StatusRow ok={system.ffmpeg_available} label="ffmpeg (thumbnails, watermark, music)" />
            <StatusRow ok={system.node_available} label="Node.js (TikTok signature service)" />
            <div className="flex items-center justify-between py-2.5">
              <span className="text-sm text-tiktok-text">Scheduler</span>
              <span className={clsx("flex items-center gap-1.5 text-sm font-medium", schedulerAlive ? "text-emerald-400" : "text-tiktok-muted")}>
                <Clock size={15} />
                {schedulerAlive ? "running" : "not detected"} · last seen {timeAgo(system.scheduler_last_seen)}
              </span>
            </div>
            <div className="mt-3 pt-3 border-t border-tiktok-border grid grid-cols-3 gap-3 text-xs text-tiktok-muted">
              <div><span className="block text-tiktok-text">Cookies</span>{system.cookies_dir}</div>
              <div><span className="block text-tiktok-text">Videos</span>{system.videos_dir}</div>
              <div><span className="block text-tiktok-text">Music</span>{system.music_dir}</div>
            </div>
          </>
        ) : (
          <p className="text-sm text-tiktok-muted">Loading…</p>
        )}
      </div>

      {form && (
        <div className="card">
          <h3 className="text-sm font-semibold text-tiktok-muted uppercase tracking-wide mb-3">
            Default upload options
          </h3>
          <p className="text-xs text-tiktok-muted mb-4">
            Pre-fills the Upload page for new uploads — doesn't affect ones already in flight.
          </p>
          <div className="grid grid-cols-2 gap-3 mb-4">
            {(
              [
                ["allow_comment", "Allow comments"],
                ["allow_duet", "Allow duet"],
                ["allow_stitch", "Allow stitch"],
                ["visibility_type", "Private by default"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-tiktok-text">
                <input
                  type="checkbox"
                  className="accent-brand-500 h-4 w-4"
                  checked={form[key] === 1}
                  onChange={e => setForm({ ...form, [key]: e.target.checked ? 1 : 0 })}
                />
                {label}
              </label>
            ))}
          </div>
          <div className="mb-4">
            <label className="label">Default watermark text</label>
            <input
              className="input max-w-xs"
              placeholder="(none)"
              value={form.watermark_text ?? ""}
              onChange={e => setForm({ ...form, watermark_text: e.target.value || null })}
            />
          </div>
          <button className="btn-primary" onClick={() => saveMut.mutate(form)} disabled={saveMut.isPending}>
            {saveMut.isPending ? "Saving…" : "Save defaults"}
          </button>
        </div>
      )}
    </div>
  );
}
