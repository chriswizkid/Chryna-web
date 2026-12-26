"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Gavel, RefreshCw, Search, ShieldCheck, X } from "lucide-react";
import { useFeedback } from "@/components/ui/feedback";

type Action = { id: string; moderator_id: string; target_id: string; action: string; reason: string; created_at: string };
type Warning = { id: string; user_id: string; moderator_id: string; reason: string; created_at: string };
type Data = { actions: Action[]; warnings: Warning[]; counts: Array<{ action: string; total: number }> };

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function label(value: string) {
  return value.replace(/[_-]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function ModerationPage({ guildId }: { guildId: string }) {
  const { notify } = useFeedback();
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);

  const [targetUserId, setTargetUserId] = useState("");
  const [modAction, setModAction] = useState<"warn" | "timeout" | "kick" | "ban" | "unban">("warn");
  const [reason, setReason] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(10);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/moderation`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load moderation history.");
      setData(result as Data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load moderation history.");
    } finally {
      setLoading(false);
    }
  }, [guildId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const filteredActions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.actions ?? []).filter((item) => {
      if (actionFilter !== "all" && item.action !== actionFilter) return false;
      if (!q) return true;
      return (
        item.target_id.includes(q) ||
        item.moderator_id.includes(q) ||
        (item.reason || "").toLowerCase().includes(q)
      );
    });
  }, [data, search, actionFilter]);

  const actionTypes = useMemo(() => {
    const set = new Set((data?.actions ?? []).map((a) => a.action));
    return ["all", ...Array.from(set)];
  }, [data]);

  const submitModAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/moderation-action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: modAction,
          targetUserId,
          reason,
          durationMinutes: modAction === "timeout" ? durationMinutes : undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Moderation execution refused by server.");
      notify("Moderation action confirmed by Bot API.", "success");
      setModalOpen(false);
      setTargetUserId("");
      setReason("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Bot API unavailable.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <section className="panel placeholder-panel">
        <RefreshCw className="servers-spinner" size={22} />
        <h3>Loading moderation history</h3>
        <p>Reading recent staff actions and warnings.</p>
      </section>
    );
  }

  return (
    <div className="moderation-dashboard-content">
      <div className="section-heading">
        <div>
          <h3>Moderation activity</h3>
          <p>Actions execute only when confirmed by the connected Bot Control API.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="subtle-button" onClick={() => { setLoading(true); void load(); }}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button type="button" className="primary-button" onClick={() => setModalOpen(true)}>
            <Gavel size={14} /> Take action
          </button>
        </div>
      </div>

      {error && (
        <p className="ticket-panel-error">
          <AlertCircle size={14} /> {error}
        </p>
      )}

      <section className="moderation-count-grid">
        {(data?.counts ?? []).map((count) => (
          <article className="panel moderation-count-card" key={count.action}>
            <span>{label(count.action)}</span>
            <strong className="font-mono tabular-nums">{count.total.toLocaleString()}</strong>
            <small>Last 30 days</small>
          </article>
        ))}
        {!data?.counts.length && (
          <article className="panel moderation-count-card">
            <span>Recorded actions</span>
            <strong className="font-mono tabular-nums">0</strong>
            <small>Last 30 days</small>
          </article>
        )}
      </section>

      <section className="panel moderation-history-panel">
        <div className="panel-heading">
          <div>
            <h3>Recent staff actions</h3>
            <p>Latest 50 moderation actions.</p>
          </div>
          <ShieldCheck size={18} />
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs">
            <Search size={14} className="text-[var(--muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by user ID or reason..."
              className="w-full bg-transparent text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]"
            />
          </label>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs text-[var(--foreground)]"
          >
            {actionTypes.map((type) => (
              <option key={type} value={type}>
                {type === "all" ? "All actions" : label(type)}
              </option>
            ))}
          </select>
        </div>

        {!filteredActions.length ? (
          <div className="empty-state">
            <strong>No moderation actions found</strong>
            <span>Actions recorded by Chryna will appear here.</span>
          </div>
        ) : (
          <div className="ticket-table-wrap">
            <table className="ticket-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Moderator</th>
                  <th>Target</th>
                  <th>Reason</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {filteredActions.map((item) => (
                  <tr key={item.id}>
                    <td>{label(item.action)}</td>
                    <td className="font-mono tabular-nums">{item.moderator_id}</td>
                    <td className="font-mono tabular-nums">{item.target_id}</td>
                    <td>{item.reason || "—"}</td>
                    <td className="font-mono tabular-nums">{dateLabel(item.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel moderation-history-panel">
        <div className="panel-heading">
          <div>
            <h3>Recent warnings</h3>
            <p>Latest 50 warning records.</p>
          </div>
        </div>
        {!data?.warnings.length ? (
          <div className="empty-state">
            <strong>No warnings recorded</strong>
            <span>Warnings issued with Chryna will appear here.</span>
          </div>
        ) : (
          <div className="ticket-table-wrap">
            <table className="ticket-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Moderator</th>
                  <th>Reason</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {data.warnings.map((item) => (
                  <tr key={item.id}>
                    <td className="font-mono tabular-nums">{item.user_id}</td>
                    <td className="font-mono tabular-nums">{item.moderator_id}</td>
                    <td>{item.reason || "—"}</td>
                    <td className="font-mono tabular-nums">{dateLabel(item.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mod-dialog-title"
        >
          <form
            onSubmit={submitModAction}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--glass-surface-strong)] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 id="mod-dialog-title" className="m-0 text-base font-semibold text-[var(--foreground)]">
                  Moderation action
                </h3>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Refuses execution unless the live Bot API confirms the action.
                </p>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="icon-button" aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
              Action
              <select
                value={modAction}
                onChange={(e) => setModAction(e.target.value as typeof modAction)}
                className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
              >
                <option value="warn">Warn</option>
                <option value="timeout">Timeout</option>
                <option value="kick">Kick</option>
                <option value="ban">Ban</option>
                <option value="unban">Unban</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
              Target Discord user ID
              <input
                required
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
                placeholder="17–20 digit user ID"
                className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 font-mono text-sm text-[var(--foreground)]"
              />
            </label>
            {modAction === "timeout" && (
              <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
                Duration (minutes)
                <input
                  type="number"
                  min={1}
                  max={40320}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value) || 10)}
                  className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 font-mono text-sm text-[var(--foreground)]"
                />
              </label>
            )}
            <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
              Reason
              <textarea
                rows={3}
                maxLength={512}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Optional audit reason"
                className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="subtle-button">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="primary-button">
                {submitting ? "Executing..." : "Submit to Bot API"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
