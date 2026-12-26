"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Archive, Download, RefreshCw, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import { useFeedback } from "@/components/ui/feedback";

type BackupItem = {
  id: string;
  label: string;
  created_by: string;
  created_at: string;
};

export default function BackupPage({ guildId }: { guildId: string }) {
  const { notify, confirmAction } = useFeedback();
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [label, setLabel] = useState("");
  const [databaseMode, setDatabaseMode] = useState<"mock" | "postgres">("mock");
  const [error, setError] = useState("");

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/backups`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setBackups(Array.isArray(data.backups) ? data.backups : []);
      setDatabaseMode(data.databaseMode === "postgres" ? "postgres" : "mock");
    } catch {
      // Ignore silent history read failures in disconnected mode
    }
  }, [guildId]);

  useEffect(() => {
    void Promise.resolve().then(loadHistory);
  }, [loadHistory]);

  async function exportBackup() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/backup`, { cache: "no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Could not create a configuration backup.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `chryna-backup-${guildId}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      notify("Configuration backup downloaded.", "success");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create a configuration backup.");
    } finally {
      setLoading(false);
    }
  }

  async function createSnapshot(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/backups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not create snapshot.");
      notify("Server configuration snapshot created.", "success");
      setLabel("");
      await loadHistory();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Snapshot failed.", "error");
    } finally {
      setCreating(false);
    }
  }

  async function restoreSnapshot(item: BackupItem) {
    const ok = await confirmAction({
      title: `Restore "${item.label}"?`,
      message: "This overwrites current server settings with this snapshot and queues a bot synchronization job.",
      confirmLabel: "Restore snapshot",
      danger: false,
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/backups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore", backupId: item.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Restore failed.");
      notify(data.message || "Snapshot restored.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Restore failed.", "error");
    }
  }

  async function deleteSnapshot(item: BackupItem) {
    const ok = await confirmAction({
      title: `Delete backup "${item.label}"?`,
      message: "This permanently removes the stored snapshot from PostgreSQL.",
      confirmLabel: "Delete backup",
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/backups?id=${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Delete failed.");
      notify("Backup deleted.", "success");
      await loadHistory();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Delete failed.", "error");
    }
  }

  return (
    <div className="backup-dashboard-content">
      <div className="section-heading">
        <div>
          <h3>Configuration backups</h3>
          <p>Download portable JSON exports or manage stored PostgreSQL snapshots.</p>
        </div>
        <button type="button" className="subtle-button" onClick={() => void loadHistory()}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {error && (
        <p className="ticket-panel-error">
          <AlertCircle size={14} /> {error}
        </p>
      )}

      <section className="panel backup-card">
        <div className="backup-icon">
          <Archive size={23} />
        </div>
        <h3>Export server configuration</h3>
        <p>
          Download a JSON backup containing your prefix, feature settings, welcome and goodbye
          messages, invite tracking, audit log settings, AutoMod rules, ticket panels, and ticket types.
        </p>
        <div className="backup-includes">
          <span><ShieldCheck size={14} /> Server settings</span>
          <span><ShieldCheck size={14} /> AutoMod rules and exemptions</span>
          <span><ShieldCheck size={14} /> Ticket panel and type definitions</span>
          <span><ShieldCheck size={14} /> Welcome, goodbye and audit settings</span>
        </div>
        <div className="backup-warning">
          For safety, active tickets, transcript contents, webhook URLs, OAuth tokens, and bot
          credentials are always excluded from backups.
        </div>
        <button className="primary-button" disabled={loading} onClick={() => void exportBackup()}>
          <Download size={16} /> {loading ? "Preparing backup…" : "Download JSON backup"}
        </button>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
        <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Saved snapshots</h3>
        <p className="mt-1 text-xs text-[var(--muted)]">
          {databaseMode === "mock"
            ? "Snapshot storage requires PostgreSQL (DATABASE_URL)."
            : "Create, restore, or delete server-side configuration snapshots."}
        </p>

        <form onSubmit={createSnapshot} className="mt-4 flex flex-wrap gap-3">
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={80}
            placeholder="Snapshot label (optional)"
            className="min-w-[220px] flex-1 rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
          />
          <button type="submit" disabled={creating} className="primary-button">
            {creating ? "Saving..." : "Create snapshot"}
          </button>
        </form>

        {backups.length === 0 ? (
          <p className="mt-5 text-xs text-[var(--muted)]">No stored snapshots yet.</p>
        ) : (
          <div className="mt-4 divide-y divide-[var(--border)]">
            {backups.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="text-sm font-semibold text-[var(--foreground)]">{b.label}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-[var(--muted)] tabular-nums">
                    {new Date(b.created_at).toLocaleString()} · by {b.created_by}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void restoreSnapshot(b)}
                    className="subtle-button"
                  >
                    <RotateCcw size={13} /> Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteSnapshot(b)}
                    className="icon-button danger"
                    aria-label={`Delete ${b.label}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
