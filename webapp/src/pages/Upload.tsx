import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useDropzone } from "react-dropzone";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, UploadCloud, Users, XCircle } from "lucide-react";
import { Accounts, Music, Schedules, Settings, Uploads, UploadJob } from "../api/client";
import clsx from "clsx";

const ytRe =
  /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)[\w-]+/i;

const schema = z
  .object({
    username: z.string().optional(),
    title: z.string().min(1, "Required").max(2200, "Max 2200 chars"),
    source_type: z.enum(["local", "youtube"]),
    youtube_url: z.string().optional(),
    scheduled_for: z.string().optional(), // datetime-local
    // Options
    allow_comment: z.number().default(1),
    allow_duet: z.number().default(0),
    allow_stitch: z.number().default(0),
    visibility_type: z.number().default(0),
    add_watermark: z.boolean().default(false),
    watermark_text: z.string().max(60, "Max 60 chars").default("Patrick"),
    music_track: z.string().default(""),
    proxy: z.string().default(""),
  })
  .superRefine((val, ctx) => {
    if (val.source_type === "youtube") {
      if (!val.youtube_url) {
        ctx.addIssue({ code: "custom", path: ["youtube_url"], message: "Required" });
      } else if (!ytRe.test(val.youtube_url)) {
        ctx.addIssue({ code: "custom", path: ["youtube_url"], message: "Not a valid YouTube URL" });
      }
    }
    if (val.proxy && !/^https?:\/\/.+/i.test(val.proxy)) {
      ctx.addIssue({ code: "custom", path: ["proxy"], message: "Must start with http:// or https://" });
    }
    if (val.scheduled_for) {
      const when = new Date(val.scheduled_for);
      if (isNaN(when.getTime()) || when.getTime() <= Date.now()) {
        ctx.addIssue({ code: "custom", path: ["scheduled_for"], message: "Must be in the future" });
      }
    }
    if (val.scheduled_for && val.visibility_type === 1) {
      ctx.addIssue({
        code: "custom",
        path: ["visibility_type"],
        message: "Private videos cannot be scheduled",
      });
    }
  });

type FormValues = z.infer<typeof schema>;

/** Subscribes to a job's SSE stream and resolves once it hits a terminal
 * state, calling onProgress for every intermediate update. */
function watchJob(
  jobId: string,
  onProgress: (job: Pick<UploadJob, "stage" | "percent">) => void,
): Promise<{ ok: boolean; message: string }> {
  return new Promise((resolve, reject) => {
    const es = new EventSource(Uploads.jobEventsUrl(jobId));
    es.addEventListener("progress", (e: MessageEvent) => {
      const data = JSON.parse(e.data);
      onProgress({ stage: data.stage, percent: data.percent });
      if (data.status === "succeeded") {
        es.close();
        resolve({ ok: true, message: data.message ?? "upload completed" });
      } else if (data.status === "failed") {
        es.close();
        resolve({ ok: false, message: data.message ?? "upload failed" });
      }
    });
    es.addEventListener("error", () => {
      es.close();
      reject(new Error("Lost connection to the server while tracking progress."));
    });
  });
}

interface AccountProgress {
  stage: string;
  percent: number | null;
  done: boolean;
  ok: boolean | null;
  message: string | null;
}

function ProgressBar({ percent }: { percent: number | null }) {
  return (
    <div className="h-1.5 w-full rounded-full bg-tiktok-border overflow-hidden">
      {percent !== null ? (
        <div
          className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-brand-500 transition-all duration-300"
          style={{ width: `${Math.max(percent, 3)}%` }}
        />
      ) : (
        <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-cyan-500 to-brand-500 animate-[loader_1.2s_ease-in-out_infinite]" />
      )}
    </div>
  );
}

export default function UploadPage() {
  const { data: accounts } = useQuery({ queryKey: ["accounts"], queryFn: Accounts.list });
  const { data: musicTracks } = useQuery({ queryKey: ["music"], queryFn: Music.list });
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [bulkMode, setBulkMode] = useState(false);
  const [bulkAccounts, setBulkAccounts] = useState<string[]>([]);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkProgress, setBulkProgress] = useState<Record<string, AccountProgress>>({});

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      source_type: "local",
      allow_comment: 1,
      allow_duet: 0,
      allow_stitch: 0,
      visibility_type: 0,
      add_watermark: false,
      watermark_text: "Patrick",
      music_track: "",
      proxy: "",
    },
  });
  const sourceType = form.watch("source_type");

  // Pre-fill from saved defaults (Settings page) once, without clobbering
  // anything the user has already started typing.
  useEffect(() => {
    Settings.getDefaults().then(d => {
      form.setValue("allow_comment", d.allow_comment);
      form.setValue("allow_duet", d.allow_duet);
      form.setValue("allow_stitch", d.allow_stitch);
      form.setValue("visibility_type", d.visibility_type);
      if (d.watermark_text) {
        form.setValue("add_watermark", true);
        form.setValue("watermark_text", d.watermark_text);
      }
      if (d.music_track) form.setValue("music_track", d.music_track);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filePreviewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl); }, [filePreviewUrl]);

  const dz = useDropzone({
    accept: { "video/mp4": [".mp4"], "video/webm": [".webm"] },
    maxFiles: 1,
    onDrop: files => {
      setFileError(null);
      setFile(files[0] ?? null);
    },
  });

  const scheduleMut = useMutation({ mutationFn: Schedules.create });

  const optionsPayload = (values: FormValues) => ({
    allow_comment: values.allow_comment,
    allow_duet: values.allow_duet,
    allow_stitch: values.allow_stitch,
    visibility_type: values.visibility_type,
    watermark_text: values.add_watermark ? values.watermark_text.trim() : null,
    music_track: values.music_track || null,
    proxy: values.proxy.trim(),
  });

  const toggleBulkAccount = (username: string) => {
    setBulkAccounts(prev =>
      prev.includes(username) ? prev.filter(u => u !== username) : [...prev, username],
    );
  };

  const runBulk = async (values: FormValues) => {
    setBulkError(null);
    if (bulkAccounts.length < 2) {
      setBulkError("Pick at least 2 accounts, or turn off bulk mode.");
      return;
    }
    if (values.source_type === "local" && !file) {
      setFileError("Drop a video file or switch to YouTube URL");
      return;
    }

    setBusy(true);
    const initial: Record<string, AccountProgress> = {};
    for (const u of bulkAccounts) initial[u] = { stage: "Queued…", percent: 0, done: false, ok: null, message: null };
    setBulkProgress(initial);

    try {
      let jobs: Record<string, string>;
      if (values.source_type === "local") {
        const fd = new FormData();
        fd.append("video", file!);
        fd.append("usernames_json", JSON.stringify(bulkAccounts));
        fd.append("title", values.title);
        fd.append("options_json", JSON.stringify(optionsPayload(values)));
        ({ jobs } = await Uploads.bulkFile(fd));
      } else {
        ({ jobs } = await Uploads.bulkYoutube({
          usernames: bulkAccounts,
          title: values.title,
          youtube_url: values.youtube_url,
          options: optionsPayload(values),
        }));
      }

      const results = await Promise.all(
        Object.entries(jobs).map(([username, jobId]) =>
          watchJob(jobId, job => {
            setBulkProgress(prev => ({
              ...prev,
              [username]: { ...prev[username], stage: job.stage, percent: job.percent },
            }));
          }).then(result => {
            setBulkProgress(prev => ({
              ...prev,
              [username]: { ...prev[username], done: true, ok: result.ok, message: result.message, percent: 100 },
            }));
            return result;
          }),
        ),
      );
      const okCount = results.filter(r => r.ok).length;
      setIsError(okCount < results.length);
      setMessage(`${okCount}/${results.length} accounts succeeded.`);
    } catch (e: any) {
      setIsError(true);
      setMessage(e?.response?.data?.detail ?? e.message);
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = async (values: FormValues) => {
    setMessage(null);
    setIsError(false);
    setProgress(null);
    setStage(null);
    setBulkProgress({});

    if (bulkMode) {
      await runBulk(values);
      return;
    }

    if (!values.username) {
      form.setError("username", { message: "Select an account" });
      return;
    }
    // Local + no file = error not covered by zod (file state is outside form).
    if (values.source_type === "local" && !file) {
      setFileError("Drop a video file or switch to YouTube URL");
      return;
    }

    setBusy(true);
    try {
      if (values.scheduled_for) {
        const whenIso = new Date(values.scheduled_for).toISOString();
        // Local files can only be scheduled if they already live on the shared
        // volume. The drag-and-drop flow here is for *immediate* uploads.
        if (values.source_type === "local") {
          setIsError(true);
          setMessage(
            "Scheduled uploads with a drag-and-drop file aren't supported — " +
              "drop the file into VideosDirPath first, or schedule a YouTube URL.",
          );
          return;
        }
        setStage("Scheduling…");
        const r = await scheduleMut.mutateAsync({
          username: values.username,
          title: values.title,
          source_type: "youtube",
          source_ref: values.youtube_url!,
          scheduled_for: whenIso,
          options: optionsPayload(values),
        });
        setMessage(`Scheduled — job #${r.id} at ${new Date(r.scheduled_for).toLocaleString()}`);
      } else if (values.source_type === "local") {
        const fd = new FormData();
        fd.append("video", file!);
        fd.append("username", values.username);
        fd.append("title", values.title);
        fd.append("options_json", JSON.stringify(optionsPayload(values)));
        setProgress(0);
        setStage("Uploading video to server…");
        const { job_id } = await Uploads.file(fd, p => {
          setProgress(p);
          if (p >= 100) setStage("Handing off to TikTok…");
        });
        const result = await watchJob(job_id, job => {
          setStage(job.stage);
          setProgress(job.percent);
        });
        setIsError(!result.ok);
        setMessage(result.message);
      } else {
        setStage("Queued…");
        setProgress(0);
        const { job_id } = await Uploads.youtube({
          username: values.username,
          title: values.title,
          youtube_url: values.youtube_url,
          options: optionsPayload(values),
        });
        const result = await watchJob(job_id, job => {
          setStage(job.stage);
          setProgress(job.percent);
        });
        setIsError(!result.ok);
        setMessage(result.message);
      }
    } catch (e: any) {
      setIsError(true);
      setMessage(e?.response?.data?.detail ?? e.message);
    } finally {
      setBusy(false);
      setProgress(null);
      setStage(null);
    }
  };

  const accountOptions = useMemo(
    () => (accounts ?? []).filter(a => a.has_valid_session),
    [accounts],
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black tracking-tight text-white">Upload</h2>
        <p className="text-sm text-tiktok-muted mt-1">
          Upload now, or set a future time to hand the job to the scheduler.
        </p>
      </div>

      <form onSubmit={form.handleSubmit(onSubmit)} className="card space-y-5 max-w-2xl">
        {/* Bulk mode toggle */}
        <div className="flex items-center justify-between">
          <label className="label mb-0">Account</label>
          <button
            type="button"
            onClick={() => {
              setBulkMode(m => !m);
              setBulkError(null);
              form.setValue("scheduled_for", "");
            }}
            className={clsx(
              "flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors",
              bulkMode
                ? "border-brand-500 bg-brand-500/15 text-brand-400"
                : "border-tiktok-border text-tiktok-muted hover:text-white",
            )}
          >
            <Users size={13} />
            Bulk mode {bulkMode ? "on" : "off"}
          </button>
        </div>

        {bulkMode ? (
          <div>
            <div className="flex flex-wrap gap-2">
              {accountOptions.map(a => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => toggleBulkAccount(a.username)}
                  className={clsx(
                    "px-3 py-1.5 rounded-full text-sm font-medium border transition-colors",
                    bulkAccounts.includes(a.username)
                      ? "border-brand-500 bg-brand-500/15 text-white"
                      : "border-tiktok-border text-tiktok-muted hover:text-white",
                  )}
                >
                  {a.username}
                </button>
              ))}
            </div>
            <p className="text-xs text-tiktok-muted mt-2">
              {bulkAccounts.length} selected · same video/caption posts to all of them · scheduling isn't
              available in bulk mode.
            </p>
            {bulkError && <p className="text-xs text-brand-400 mt-1">{bulkError}</p>}
          </div>
        ) : (
          <div>
            <select className="input" {...form.register("username")}>
              <option value="">Select an account…</option>
              {accountOptions.map(a => (
                <option key={a.id} value={a.username}>
                  {a.username}
                </option>
              ))}
            </select>
            {form.formState.errors.username && (
              <p className="text-xs text-brand-400 mt-1">{form.formState.errors.username.message}</p>
            )}
          </div>
        )}

        {/* Source toggle */}
        <div className="flex gap-1 rounded-full bg-tiktok-panel2 p-1 w-fit border border-tiktok-border">
          {(["local", "youtube"] as const).map(t => (
            <button
              key={t}
              type="button"
              className={clsx(
                "px-4 py-1.5 text-sm font-semibold rounded-full transition-colors",
                sourceType === t
                  ? "bg-brand-500 text-white shadow"
                  : "text-tiktok-muted hover:text-white",
              )}
              onClick={() => form.setValue("source_type", t)}
            >
              {t === "local" ? "Local file" : "YouTube URL"}
            </button>
          ))}
        </div>

        {sourceType === "local" ? (
          <div>
            <label className="label">Video</label>
            <div className="flex gap-4 items-start">
              {file && filePreviewUrl && (
                <video
                  src={filePreviewUrl}
                  muted
                  controls
                  className="w-28 aspect-[9/16] rounded-lg border border-tiktok-border bg-black object-cover shrink-0"
                />
              )}
              <div
                {...dz.getRootProps()}
                className={clsx(
                  "flex-1 rounded-xl border-2 border-dashed p-8 text-center cursor-pointer transition-colors",
                  dz.isDragActive
                    ? "border-cyan-500 bg-cyan-500/5"
                    : "border-tiktok-border hover:border-tiktok-muted",
                )}
              >
                <input {...dz.getInputProps()} />
                <UploadCloud className="mx-auto mb-2 text-tiktok-muted" size={28} />
                {file ? (
                  <p className="text-sm">
                    <span className="font-medium text-white">{file.name}</span>{" "}
                    <span className="text-tiktok-muted">
                      ({(file.size / 1024 / 1024).toFixed(1)} MB)
                    </span>
                  </p>
                ) : (
                  <p className="text-sm text-tiktok-muted">
                    Drop an .mp4 or .webm here, or click to pick.
                  </p>
                )}
              </div>
            </div>
            {fileError && <p className="text-xs text-brand-400 mt-1">{fileError}</p>}
          </div>
        ) : (
          <div>
            <label className="label">YouTube URL</label>
            <input
              className="input"
              placeholder="https://www.youtube.com/watch?v=…"
              {...form.register("youtube_url")}
            />
            {form.formState.errors.youtube_url && (
              <p className="text-xs text-brand-400 mt-1">
                {form.formState.errors.youtube_url.message}
              </p>
            )}
          </div>
        )}

        <div>
          <label className="label">Caption</label>
          <textarea className="input h-20" {...form.register("title")} />
          {form.formState.errors.title && (
            <p className="text-xs text-brand-400 mt-1">{form.formState.errors.title.message}</p>
          )}
        </div>

        <details className="border-t border-tiktok-border pt-4">
          <summary className="text-sm font-semibold text-tiktok-muted cursor-pointer hover:text-white">
            Advanced options
          </summary>
          <div className="grid grid-cols-2 gap-3 mt-4">
            {(
              [
                ["allow_comment", "Allow comments"],
                ["allow_duet", "Allow duet"],
                ["allow_stitch", "Allow stitch"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-tiktok-text">
                <input
                  type="checkbox"
                  className="accent-brand-500 h-4 w-4"
                  {...form.register(key, { setValueAs: v => (v ? 1 : 0) })}
                />
                {label}
              </label>
            ))}
            <label className="flex items-center gap-2 text-sm text-tiktok-text">
              <input
                type="checkbox"
                className="accent-brand-500 h-4 w-4"
                {...form.register("visibility_type", { setValueAs: v => (v ? 1 : 0) })}
              />
              Private
            </label>
          </div>
          {form.formState.errors.visibility_type && (
            <p className="text-xs text-brand-400 mt-2">
              {form.formState.errors.visibility_type.message as string}
            </p>
          )}

          <div className="mt-3 pt-3 border-t border-tiktok-border">
            <label className="flex items-center gap-2 text-sm text-tiktok-text">
              <input
                type="checkbox"
                className="accent-brand-500 h-4 w-4"
                {...form.register("add_watermark")}
              />
              Add watermark
            </label>
            {form.watch("add_watermark") && (
              <div className="mt-2">
                <input
                  className="input max-w-xs"
                  placeholder="Watermark text"
                  {...form.register("watermark_text")}
                />
                {form.formState.errors.watermark_text && (
                  <p className="text-xs text-brand-400 mt-1">
                    {form.formState.errors.watermark_text.message}
                  </p>
                )}
                <p className="text-xs text-tiktok-muted mt-1">
                  Burned into the bottom-right corner before upload.
                </p>
              </div>
            )}
          </div>

          <div className="mt-3 pt-3 border-t border-tiktok-border">
            <label className="label">Background music (optional)</label>
            <select className="input max-w-xs" {...form.register("music_track")}>
              <option value="">None — keep original audio</option>
              {musicTracks?.map(m => (
                <option key={m.name} value={m.name}>{m.name}</option>
              ))}
            </select>
            <p className="text-xs text-tiktok-muted mt-1">
              {musicTracks && musicTracks.length === 0
                ? "Drop .mp3/.m4a/.wav files into MusicDir/ to see them here."
                : "Replaces the video's original audio, looped/trimmed to fit."}
            </p>
          </div>

          <div className="mt-3 pt-3 border-t border-tiktok-border">
            <label className="label">Proxy (optional)</label>
            <input
              className="input max-w-xs"
              placeholder="http://user:pass@host:port"
              {...form.register("proxy")}
            />
            {form.formState.errors.proxy && (
              <p className="text-xs text-brand-400 mt-1">{form.formState.errors.proxy.message}</p>
            )}
            <p className="text-xs text-tiktok-muted mt-1">
              Routes this upload's TikTok requests through an HTTP(S) proxy.
            </p>
          </div>
        </details>

        {!bulkMode && (
          <div>
            <label className="label">Schedule for (optional)</label>
            <input
              type="datetime-local"
              className="input w-fit"
              {...form.register("scheduled_for")}
            />
            {form.formState.errors.scheduled_for && (
              <p className="text-xs text-brand-400 mt-1">
                {form.formState.errors.scheduled_for.message}
              </p>
            )}
            <p className="text-xs text-tiktok-muted mt-1">Leave blank to upload immediately.</p>
          </div>
        )}

        {busy && !bulkMode && (
          <div className="space-y-2 rounded-lg border border-tiktok-border bg-tiktok-panel2 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-tiktok-text">{stage ?? "Working…"}</span>
              <span className="font-mono text-tiktok-muted">
                {progress !== null ? `${progress}%` : ""}
              </span>
            </div>
            <ProgressBar percent={progress} />
          </div>
        )}

        {bulkMode && Object.keys(bulkProgress).length > 0 && (
          <div className="space-y-2 rounded-lg border border-tiktok-border bg-tiktok-panel2 p-3">
            {Object.entries(bulkProgress).map(([username, p]) => (
              <div key={username} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-tiktok-text flex items-center gap-1.5">
                    {p.done ? (
                      p.ok ? (
                        <CheckCircle2 size={13} className="text-emerald-400" />
                      ) : (
                        <XCircle size={13} className="text-brand-400" />
                      )
                    ) : null}
                    {username}
                  </span>
                  <span className="font-mono text-tiktok-muted">
                    {p.done ? p.message : `${p.stage}${p.percent !== null ? ` (${p.percent}%)` : ""}`}
                  </span>
                </div>
                <ProgressBar percent={p.done ? 100 : p.percent} />
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between pt-2">
          <div
            className={clsx(
              "flex items-center gap-1.5 text-sm font-medium",
              isError ? "text-brand-400" : "text-emerald-400",
            )}
          >
            {message && (isError ? <XCircle size={16} /> : <CheckCircle2 size={16} />)}
            {message}
          </div>
          <button className="btn-primary" disabled={busy}>
            {busy
              ? "Working…"
              : bulkMode
                ? `Upload to ${bulkAccounts.length || ""} accounts`
                : form.watch("scheduled_for")
                  ? "Schedule"
                  : "Upload now"}
          </button>
        </div>
      </form>
    </div>
  );
}
