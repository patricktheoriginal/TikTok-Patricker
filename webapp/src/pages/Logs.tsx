import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Accounts, Logs, UploadLogListItem, Uploads } from "../api/client";
import { ScrollText, X, Trash2, ChevronDown, Repeat, ExternalLink } from "lucide-react";
import clsx from "clsx";
import { Skeleton } from "../components/Skeleton";
import { useToast } from "../components/Toast";

const statusClass = (s: string) => {
  switch (s) {
    case "succeeded": return "bg-emerald-500/15 text-emerald-400";
    case "failed": return "bg-brand-500/15 text-brand-400";
    default: return "bg-cyan-500/15 text-cyan-400"; // running
  }
};

export default function LogsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [selected, setSelected] = useState<UploadLogListItem | null>(null);
  const [repostRow, setRepostRow] = useState<UploadLogListItem | null>(null);
  const [repostUsername, setRepostUsername] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["logs", statusFilter],
    queryFn: () => Logs.list({ status: statusFilter || undefined, limit: 100 }),
    refetchInterval: 5000,
  });

  const { data: accounts } = useQuery({ queryKey: ["accounts"], queryFn: Accounts.list });

  const repostMut = useMutation({
    mutationFn: () =>
      Uploads.library({
        username: repostUsername,
        title: repostRow!.title,
        video_name: repostRow!.video_name!,
        options: {},
      }),
    onSuccess: () => {
      toast.push("success", `Reposting to ${repostUsername} — check the top of Logs shortly.`);
      setRepostRow(null);
      setRepostUsername("");
      qc.invalidateQueries({ queryKey: ["logs"] });
    },
    onError: (e: any) => toast.push("error", e?.response?.data?.detail ?? e.message),
  });

  const { data: detail } = useQuery({
    queryKey: ["logs", "detail", selected?.id],
    queryFn: () => Logs.get(selected!.id),
    enabled: !!selected,
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => Logs.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["logs"] });
      toast.push("info", "Log entry deleted.");
      setSelected(null);
    },
    onError: (e: any) => toast.push("error", e?.response?.data?.detail ?? e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-white">Logs</h2>
          <p className="text-sm text-tiktok-muted mt-1">
            Every immediate/bulk upload attempt, with full captured output.
          </p>
        </div>
        <div className="relative">
          <select
            className="input pr-8 appearance-none w-40"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="running">Running</option>
            <option value="succeeded">Succeeded</option>
            <option value="failed">Failed</option>
          </select>
          <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-tiktok-muted pointer-events-none" />
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-tiktok-panel2 text-xs uppercase tracking-wide text-tiktok-muted">
            <tr>
              <th className="text-left p-3">When</th>
              <th className="text-left p-3">Account</th>
              <th className="text-left p-3">Title</th>
              <th className="text-left p-3">Source</th>
              <th className="text-left p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-tiktok-border">
            {isLoading &&
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i}>
                  {Array.from({ length: 6 }).map((__, c) => (
                    <td key={c} className="p-3"><Skeleton className="h-4 w-full max-w-[8rem]" /></td>
                  ))}
                </tr>
              ))}
            {!isLoading && data && data.length === 0 && (
              <tr>
                <td className="p-10 text-center text-tiktok-muted" colSpan={6}>
                  <ScrollText className="mx-auto mb-2 opacity-40" size={28} />
                  No uploads yet.
                </td>
              </tr>
            )}
            {data?.map(row => (
              <tr
                key={row.id}
                className="hover:bg-white/5 transition-colors cursor-pointer"
                onClick={() => setSelected(row)}
              >
                <td className="p-3 text-tiktok-muted whitespace-nowrap">
                  {new Date(row.created_at).toLocaleString()}
                </td>
                <td className="p-3 font-medium text-white">
                  {row.username}
                  {row.is_bulk && <span className="chip bg-cyan-500/15 text-cyan-400 ml-1.5">bulk</span>}
                </td>
                <td className="p-3 max-w-xs truncate text-tiktok-text" title={row.title}>{row.title}</td>
                <td className="p-3 text-tiktok-muted text-xs">{row.source_type === "youtube" ? "YouTube" : "File"}</td>
                <td className="p-3">
                  <span className={"chip " + statusClass(row.status)}>{row.status}</span>
                  {row.message && (
                    <div className="text-xs text-tiktok-muted mt-1 max-w-xs truncate" title={row.message}>
                      {row.message}
                    </div>
                  )}
                  {row.post_url && (
                    <a
                      href={row.post_url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={e => e.stopPropagation()}
                      className="text-xs text-cyan-400 hover:text-cyan-300 mt-1 inline-flex items-center gap-1"
                    >
                      <ExternalLink size={11} /> View post
                    </a>
                  )}
                </td>
                <td className="p-3 text-right space-x-3" onClick={e => e.stopPropagation()}>
                  {row.video_name && (
                    <button
                      className="text-xs text-cyan-400 hover:text-cyan-300"
                      onClick={() => { setRepostRow(row); setRepostUsername(""); }}
                    >
                      <Repeat size={14} className="inline" /> Repost
                    </button>
                  )}
                  <button
                    className="text-xs text-brand-400 hover:text-brand-300"
                    onClick={() => deleteMut.mutate(row.id)}
                  >
                    <Trash2 size={14} className="inline" /> Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-8"
          onClick={() => setSelected(null)}
        >
          <div
            className="card max-w-2xl w-full max-h-[80vh] flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between mb-3">
              <div>
                <h3 className="font-semibold text-white flex items-center gap-2">
                  {selected.username}
                  <span className={"chip " + statusClass(selected.status)}>{selected.status}</span>
                </h3>
                <p className="text-xs text-tiktok-muted mt-1">{new Date(selected.created_at).toLocaleString()}</p>
              </div>
              <button onClick={() => setSelected(null)} className="text-tiktok-muted hover:text-white">
                <X size={18} />
              </button>
            </div>
            <p className="text-sm text-tiktok-text mb-2">{selected.title}</p>
            {selected.message && (
              <p className={clsx("text-xs mb-3", selected.status === "failed" ? "text-brand-400" : "text-emerald-400")}>
                {selected.message}
              </p>
            )}
            <label className="label">Output</label>
            <pre className="flex-1 overflow-auto rounded-lg bg-black/50 border border-tiktok-border p-3 text-xs text-tiktok-muted whitespace-pre-wrap font-mono">
              {detail?.output || "Loading…"}
            </pre>
          </div>
        </div>
      )}

      {repostRow && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-8"
          onClick={() => setRepostRow(null)}
        >
          <div className="card max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <h3 className="font-semibold text-white mb-1">Repost</h3>
            <p className="text-xs text-tiktok-muted mb-3 truncate">
              {repostRow.video_name} · "{repostRow.title}"
            </p>
            <label className="label">To account</label>
            <select
              className="input"
              value={repostUsername}
              onChange={e => setRepostUsername(e.target.value)}
            >
              <option value="">Select an account…</option>
              {(accounts ?? []).filter(a => a.has_valid_session).map(a => (
                <option key={a.id} value={a.username}>{a.username}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2 mt-4">
              <button type="button" className="btn-secondary" onClick={() => setRepostRow(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={!repostUsername || repostMut.isPending}
                onClick={() => repostMut.mutate()}
              >
                {repostMut.isPending ? "Reposting…" : "Repost now"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
