import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useDropzone } from "react-dropzone";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Image as ImageIcon, Save, UploadCloud, Users, XCircle } from "lucide-react";
import { Accounts, Drafts, Logs, Music, Photo, Schedules, Settings, Uploads, UploadJob, VideoLibrary } from "../api/client";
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

function ProgressList({ items }: { items: Record<string, AccountProgress> }) {
  if (Object.keys(items).length === 0) return null;
  return (
    <div className="space-y-2 rounded-lg border border-tiktok-border bg-tiktok-panel2 p-3">
      {Object.entries(items).map(([key, p]) => (
        <div key={key} className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-tiktok-text flex items-center gap-1.5 truncate max-w-[60%]">
              {p.done ? (
                p.ok ? (
                  <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                ) : (
                  <XCircle size={13} className="text-brand-400 shrink-0" />
                )
              ) : null}
              <span className="truncate">{key}</span>
            </span>
            <span className="font-mono text-tiktok-muted">
              {p.done ? p.message : `${p.stage}${p.percent !== null ? ` (${p.percent}%)` : ""}`}
            </span>
          </div>
          <ProgressBar percent={p.done ? 100 : p.percent} />
        </div>
      ))}
    </div>
  );
}

export default function UploadPage() {
  const [searchParams] = useSearchParams();
  const { data: accounts } = useQuery({ queryKey: ["accounts"], queryFn: Accounts.list });
  const { data: musicTracks } = useQuery({ queryKey: ["music"], queryFn: Music.list });
  const { data: hashtagSuggestions } = useQuery({
    queryKey: ["logs", "hashtags"],
    queryFn: () => Logs.suggestHashtags(),
  });

  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [libraryVideoName, setLibraryVideoName] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);

  const [bulkMode, setBulkMode] = useState(false);
  const [bulkAccounts, setBulkAccounts] = useState<string[]>([]);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkProgress, setBulkProgress] = useState<Record<string, AccountProgress>>({});
  const [queueProgress, setQueueProgress] = useState<Record<string, AccountProgress>>({});

  const [photoMode, setPhotoMode] = useState(false);
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Cover-frame selection (poster_delay) — only meaningful for a single
  // freshly-dropped local file, expressed as a 0-100 percent-of-duration
  // slider so it doesn't depend on metadata having loaded yet.
  const [coverPercent, setCoverPercent] = useState(0);
  const [videoDurationMs, setVideoDurationMs] = useState<number | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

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

  // Load a draft (?draft=<id>) into the form once, on mount.
  useEffect(() => {
    const draftId = searchParams.get("draft");
    if (!draftId) return;
    Drafts.get(Number(draftId)).then(d => {
      form.setValue("title", d.title);
      if (d.username) form.setValue("username", d.username);
      let opts: any = {};
      try {
        opts = JSON.parse(d.options_json);
      } catch {
        // ignore malformed options — form keeps its defaults
      }
      if (opts.allow_comment !== undefined) form.setValue("allow_comment", opts.allow_comment);
      if (opts.allow_duet !== undefined) form.setValue("allow_duet", opts.allow_duet);
      if (opts.allow_stitch !== undefined) form.setValue("allow_stitch", opts.allow_stitch);
      if (opts.visibility_type !== undefined) form.setValue("visibility_type", opts.visibility_type);
      if (opts.watermark_text) {
        form.setValue("add_watermark", true);
        form.setValue("watermark_text", opts.watermark_text);
      }
      if (opts.music_track) form.setValue("music_track", opts.music_track);
      if (opts.proxy) form.setValue("proxy", opts.proxy);

      if (d.source_type === "youtube") {
        form.setValue("source_type", "youtube");
        form.setValue("youtube_url", d.source_ref);
      } else {
        form.setValue("source_type", "local");
        setLibraryVideoName(d.source_ref);
      }
      setMessage(`Loaded draft #${d.id}.`);
      setIsError(false);
    }).catch(e => {
      setIsError(true);
      setMessage(e?.response?.data?.detail ?? "Could not load that draft.");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const primaryFile = files[0] ?? null;
  const filePreviewUrl = useMemo(() => (primaryFile ? URL.createObjectURL(primaryFile) : null), [primaryFile]);
  useEffect(() => () => { if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl); }, [filePreviewUrl]);

  const dz = useDropzone({
    accept: { "video/mp4": [".mp4"], "video/webm": [".webm"] },
    maxFiles: 20,
    onDrop: dropped => {
      setFileError(null);
      setFiles(dropped);
      setLibraryVideoName(null);
      setCoverPercent(0);
      setVideoDurationMs(null);
    },
  });

  const photoDz = useDropzone({
    accept: { "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] },
    maxFiles: 35,
    onDrop: dropped => {
      setPhotoError(null);
      setPhotoFiles(dropped);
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
    cover_ms:
      !bulkMode && files.length === 1 && videoDurationMs
        ? Math.round((coverPercent / 100) * videoDurationMs)
        : null,
  });

  const toggleBulkAccount = (username: string) => {
    setBulkAccounts(prev =>
      prev.includes(username) ? prev.filter(u => u !== username) : [...prev, username],
    );
  };

  const appendHashtag = (tag: string) => {
    const current = form.getValues("title") || "";
    if (current.toLowerCase().includes(tag.toLowerCase())) return;
    form.setValue("title", current.trim().length ? `${current.trim()} ${tag}` : tag);
  };

  const runPhoto = async (values: FormValues) => {
    setPhotoError(null);
    if (!values.username) {
      form.setError("username", { message: "Select an account" });
      return;
    }
    if (photoFiles.length < 2) {
      setPhotoError("Photo posts need at least 2 images.");
      return;
    }
    setBusy(true);
    setProgress(0);
    setStage("Queued…");
    try {
      const fd = new FormData();
      photoFiles.forEach(f => fd.append("images", f));
      fd.append("username", values.username);
      fd.append("title", values.title);
      fd.append("options_json", JSON.stringify(optionsPayload(values)));
      const { job_id } = await Photo.upload(fd);
      const result = await watchJob(job_id, job => {
        setStage(job.stage);
        setProgress(job.percent);
      });
      setIsError(!result.ok);
      setMessage(result.message);
    } catch (e: any) {
      setIsError(true);
      setMessage(e?.response?.data?.detail ?? e.message);
    } finally {
      setBusy(false);
      setProgress(null);
      setStage(null);
    }
  };

  const runQueue = async (values: FormValues) => {
    setBusy(true);
    const initial: Record<string, AccountProgress> = {};
    for (const f of files) initial[f.name] = { stage: "Queued…", percent: 0, done: false, ok: null, message: null };
    setQueueProgress(initial);
    try {
      const fd = new FormData();
      files.forEach(f => fd.append("videos", f));
      fd.append("username", values.username!);
      fd.append("title", values.title);
      fd.append("options_json", JSON.stringify(optionsPayload(values)));
      const { jobs } = await Uploads.queueFile(fd);
      const results = await Promise.all(
        Object.entries(jobs).map(([name, jobId]) =>
          watchJob(jobId, job => {
            setQueueProgress(prev => ({
              ...prev,
              [name]: { ...prev[name], stage: job.stage, percent: job.percent },
            }));
          }).then(result => {
            setQueueProgress(prev => ({
              ...prev,
              [name]: { ...prev[name], done: true, ok: result.ok, message: result.message, percent: 100 },
            }));
            return result;
          }),
        ),
      );
      const okCount = results.filter(r => r.ok).length;
      setIsError(okCount < results.length);
      setMessage(`${okCount}/${results.length} videos uploaded.`);
    } catch (e: any) {
      setIsError(true);
      setMessage(e?.response?.data?.detail ?? e.message);
    } finally {
      setBusy(false);
    }
  };

  const runBulk = async (values: FormValues) => {
    setBulkError(null);
    if (bulkAccounts.length < 2) {
      setBulkError("Pick at least 2 accounts, or turn off bulk mode.");
      return;
    }
    if (values.source_type === "local" && !primaryFile) {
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
        fd.append("video", primaryFile!);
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

  const saveDraft = async () => {
    setMessage(null);
    setIsError(false);
    const values = form.getValues();
    setSavingDraft(true);
    try {
      let source_type: "library" | "youtube";
      let source_ref: string;
      if (values.source_type === "youtube") {
        if (!values.youtube_url) throw new Error("Add a YouTube URL first");
        source_type = "youtube";
        source_ref = values.youtube_url;
      } else if (libraryVideoName) {
        source_type = "library";
        source_ref = libraryVideoName;
      } else if (primaryFile) {
        const saved = await VideoLibrary.upload(primaryFile);
        source_type = "library";
        source_ref = saved.name;
      } else {
        throw new Error("Add a video or YouTube URL first");
      }
      const draft = await Drafts.create({
        username: values.username || null,
        title: values.title,
        source_type,
        source_ref,
        options: optionsPayload(values),
      });
      setMessage(`Saved as draft #${draft.id}.`);
    } catch (e: any) {
      setIsError(true);
      setMessage(e?.response?.data?.detail ?? e.message);
    } finally {
      setSavingDraft(false);
    }
  };

  const onSubmit = async (values: FormValues) => {
    setMessage(null);
    setIsError(false);
    setProgress(null);
    setStage(null);
    setBulkProgress({});
    setQueueProgress({});

    if (photoMode) {
      await runPhoto(values);
      return;
    }
    if (bulkMode) {
      await runBulk(values);
      return;
    }

    if (!values.username) {
      form.setError("username", { message: "Select an account" });
      return;
    }
    if (values.source_type === "local" && files.length > 1) {
      await runQueue(values);
      return;
    }
    // Local + no file + no library reference = error not covered by zod.
    if (values.source_type === "local" && !primaryFile && !libraryVideoName) {
      setFileError("Drop a video file or switch to YouTube URL");
      return;
    }

    setBusy(true);
    try {
      if (values.scheduled_for) {
        const whenIso = new Date(values.scheduled_for).toISOString();
        if (values.source_type === "local") {
          setIsError(true);
          setMessage(
            "Scheduled uploads with a local file aren't supported — " +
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
      } else if (values.source_type === "local" && libraryVideoName && !primaryFile) {
        setStage("Uploading to TikTok…");
        setProgress(0);
        const { job_id } = await Uploads.library({
          username: values.username,
          title: values.title,
          video_name: libraryVideoName,
          options: optionsPayload(values),
        });
        const result = await watchJob(job_id, job => {
          setStage(job.stage);
          setProgress(job.percent);
        });
        setIsError(!result.ok);
        setMessage(result.message);
      } else if (values.source_type === "local") {
        const fd = new FormData();
        fd.append("video", primaryFile!);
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
        {/* Mode toggles */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <label className="label mb-0">Account</label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setPhotoMode(m => !m);
                setBulkMode(false);
                setBulkError(null);
              }}
              className={clsx(
                "flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors",
                photoMode
                  ? "border-cyan-500 bg-cyan-500/15 text-cyan-400"
                  : "border-tiktok-border text-tiktok-muted hover:text-white",
              )}
            >
              <ImageIcon size={13} />
              Photo post (Beta) {photoMode ? "on" : "off"}
            </button>
            <button
              type="button"
              onClick={() => {
                setBulkMode(m => !m);
                setPhotoMode(false);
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

        {photoMode ? (
          <div>
            <label className="label">Images (2-35)</label>
            <div
              {...photoDz.getRootProps()}
              className={clsx(
                "rounded-xl border-2 border-dashed p-8 text-center cursor-pointer transition-colors",
                photoDz.isDragActive
                  ? "border-cyan-500 bg-cyan-500/5"
                  : "border-tiktok-border hover:border-tiktok-muted",
              )}
            >
              <input {...photoDz.getInputProps()} />
              <ImageIcon className="mx-auto mb-2 text-tiktok-muted" size={28} />
              {photoFiles.length > 0 ? (
                <p className="text-sm text-white font-medium">{photoFiles.length} images selected</p>
              ) : (
                <p className="text-sm text-tiktok-muted">Drop .jpg/.png/.webp images here, or click to pick.</p>
              )}
            </div>
            {photoError && <p className="text-xs text-brand-400 mt-1">{photoError}</p>}
            <p className="text-xs text-tiktok-muted mt-1">
              Beta/experimental — TikTok's photo-post API isn't verified against a real account by this
              project. If it fails, the Logs page shows exactly what TikTok returned.
            </p>
          </div>
        ) : (
          <>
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
                <label className="label">
                  Video {!bulkMode && "(drop several to queue them one after another to this account)"}
                </label>
                {libraryVideoName && files.length === 0 && (
                  <div className="mb-2 flex items-center justify-between rounded-lg border border-cyan-500/30 bg-cyan-500/5 px-3 py-2 text-xs">
                    <span className="text-cyan-400">From library: {libraryVideoName}</span>
                    <button
                      type="button"
                      className="text-tiktok-muted hover:text-white"
                      onClick={() => setLibraryVideoName(null)}
                    >
                      Clear
                    </button>
                  </div>
                )}
                <div className="flex gap-4 items-start">
                  {primaryFile && filePreviewUrl && files.length === 1 && (
                    <video
                      ref={previewVideoRef}
                      src={filePreviewUrl}
                      muted
                      controls
                      onLoadedMetadata={e => setVideoDurationMs(e.currentTarget.duration * 1000)}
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
                    {files.length > 0 ? (
                      files.length === 1 ? (
                        <p className="text-sm">
                          <span className="font-medium text-white">{primaryFile!.name}</span>{" "}
                          <span className="text-tiktok-muted">
                            ({(primaryFile!.size / 1024 / 1024).toFixed(1)} MB)
                          </span>
                        </p>
                      ) : (
                        <p className="text-sm text-white font-medium">{files.length} videos queued</p>
                      )
                    ) : (
                      <p className="text-sm text-tiktok-muted">
                        Drop .mp4 or .webm here, or click to pick.
                      </p>
                    )}
                  </div>
                </div>
                {fileError && <p className="text-xs text-brand-400 mt-1">{fileError}</p>}

                {!bulkMode && files.length === 1 && videoDurationMs && (
                  <div className="mt-3">
                    <label className="label">Cover frame ({coverPercent}%)</label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={coverPercent}
                      onChange={e => {
                        const pct = Number(e.target.value);
                        setCoverPercent(pct);
                        if (previewVideoRef.current) {
                          previewVideoRef.current.currentTime = (pct / 100) * (videoDurationMs / 1000);
                        }
                      }}
                      className="w-full accent-brand-500"
                    />
                    <p className="text-xs text-tiktok-muted mt-1">
                      Scrub to preview, then submit — that frame becomes the TikTok cover.
                    </p>
                  </div>
                )}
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
          </>
        )}

        <div>
          <label className="label">Caption</label>
          <textarea className="input h-20" {...form.register("title")} />
          {form.formState.errors.title && (
            <p className="text-xs text-brand-400 mt-1">{form.formState.errors.title.message}</p>
          )}
          {hashtagSuggestions && hashtagSuggestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {hashtagSuggestions.map(tag => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => appendHashtag(tag)}
                  className="chip bg-tiktok-panel2 text-tiktok-muted hover:text-white hover:border-brand-500 border border-transparent transition-colors"
                >
                  {tag}
                </button>
              ))}
            </div>
          )}
        </div>

        {!photoMode && (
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
        )}

        {!bulkMode && !photoMode && (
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

        {busy && !bulkMode && Object.keys(queueProgress).length === 0 && (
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

        {bulkMode && <ProgressList items={bulkProgress} />}
        {!bulkMode && <ProgressList items={queueProgress} />}

        <div className="flex items-center justify-between pt-2 gap-3">
          <div
            className={clsx(
              "flex items-center gap-1.5 text-sm font-medium min-w-0",
              isError ? "text-brand-400" : "text-emerald-400",
            )}
          >
            {message && (isError ? <XCircle size={16} className="shrink-0" /> : <CheckCircle2 size={16} className="shrink-0" />)}
            <span className="truncate">{message}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!bulkMode && !photoMode && (
              <button
                type="button"
                className="btn-secondary"
                disabled={savingDraft || busy}
                onClick={saveDraft}
              >
                <Save size={14} />
                {savingDraft ? "Saving…" : "Save as draft"}
              </button>
            )}
            <button className="btn-primary" disabled={busy}>
              {busy
                ? "Working…"
                : photoMode
                  ? "Upload photo post"
                  : bulkMode
                    ? `Upload to ${bulkAccounts.length || ""} accounts`
                    : files.length > 1
                      ? `Queue ${files.length} uploads`
                      : form.watch("scheduled_for")
                        ? "Schedule"
                        : "Upload now"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
