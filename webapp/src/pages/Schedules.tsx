import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Schedules } from "../api/client";
import { Ban, RotateCw, Trash2, CalendarClock } from "lucide-react";
import { useToast } from "../components/Toast";
import { SkeletonRows } from "../components/Skeleton";

const statusClass = (s: string) => {
  switch (s) {
    case "succeeded": return "bg-emerald-500/15 text-emerald-400";
    case "failed":    return "bg-brand-500/15 text-brand-400";
    case "running":   return "bg-cyan-500/15 text-cyan-400";
    case "cancelled": return "bg-white/10 text-tiktok-muted";
    default:          return "bg-amber-500/15 text-amber-400"; // pending
  }
};

export default function SchedulesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({
    queryKey: ["schedules"],
    queryFn: Schedules.list,
    refetchInterval: 5000, // poll while the scheduler works
  });

  const onErr = (e: any) => toast.push("error", e?.response?.data?.detail ?? e.message);

  const cancelMut = useMutation({
    mutationFn: (id: number) => Schedules.cancel(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["schedules"] });
      toast.push("info", "Schedule cancelled.");
    },
    onError: onErr,
  });
  const retryMut = useMutation({
    mutationFn: (id: number) => Schedules.retry(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["schedules"] });
      toast.push("info", "Queued for retry.");
    },
    onError: onErr,
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) => Schedules.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["schedules"] });
      toast.push("info", "Schedule deleted.");
    },
    onError: onErr,
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black tracking-tight text-white">Schedules</h2>
        <p className="text-sm text-tiktok-muted mt-1">
          Future uploads handled by the scheduler service.
        </p>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-tiktok-panel2 text-xs uppercase tracking-wide text-tiktok-muted">
            <tr>
              <th className="text-left p-3">When</th>
              <th className="text-left p-3">Title</th>
              <th className="text-left p-3">Source</th>
              <th className="text-left p-3">Status</th>
              <th className="text-left p-3">Attempts</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-tiktok-border">
            {isLoading && <SkeletonRows cols={6} />}
            {!isLoading && data && data.length === 0 && (
              <tr>
                <td className="p-10 text-center text-tiktok-muted" colSpan={6}>
                  <CalendarClock className="mx-auto mb-2 opacity-40" size={28} />
                  Nothing scheduled.
                </td>
              </tr>
            )}
            {data?.map(s => (
              <tr key={s.id} className="hover:bg-white/5 transition-colors">
                <td className="p-3 text-tiktok-muted">
                  {new Date(s.scheduled_for).toLocaleString()}
                </td>
                <td className="p-3 font-medium text-white max-w-xs truncate" title={s.title}>{s.title}</td>
                <td className="p-3 text-tiktok-muted text-xs">
                  {s.source_type === "youtube" ? "YouTube" : "File"}
                </td>
                <td className="p-3">
                  <span className={"chip " + statusClass(s.status)}>{s.status}</span>
                  {s.result_text && (
                    <div className="text-xs text-tiktok-muted mt-1 max-w-xs truncate" title={s.result_text}>
                      {s.result_text}
                    </div>
                  )}
                </td>
                <td className="p-3 text-tiktok-muted">{s.attempts}</td>
                <td className="p-3 text-right space-x-3 whitespace-nowrap">
                  {s.status === "pending" && (
                    <button className="text-xs text-tiktok-muted hover:text-white" onClick={() => cancelMut.mutate(s.id)}>
                      <Ban size={14} className="inline" /> Cancel
                    </button>
                  )}
                  {s.status === "failed" && (
                    <button className="text-xs text-cyan-400 hover:text-cyan-300" onClick={() => retryMut.mutate(s.id)}>
                      <RotateCw size={14} className="inline" /> Retry
                    </button>
                  )}
                  {s.status !== "running" && (
                    <button className="text-xs text-brand-400 hover:text-brand-300" onClick={() => deleteMut.mutate(s.id)}>
                      <Trash2 size={14} className="inline" /> Delete
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
