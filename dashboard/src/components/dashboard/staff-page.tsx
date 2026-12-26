"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Shield, Trash2, UserPlus } from "lucide-react";
import { useFeedback } from "@/components/ui/feedback";

type StaffMember = {
  id: string;
  user_id: string;
  display_name: string | null;
  role_label: string;
  access_level: string;
  permissions: string[];
  status: string;
  granted_by: string;
  updated_at: string;
};

type StaffHistory = {
  id: string;
  actor_id: string;
  action: string;
  target: string;
  created_at: string;
};

const permissionOptions = [
  "tickets.view",
  "tickets.manage",
  "moderation.view",
  "automod.edit",
  "commands.edit",
  "announcements.manage",
  "analytics.view",
];

export default function StaffPage({ guildId }: { guildId: string }) {
  const { notify, confirmAction } = useFeedback();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [history, setHistory] = useState<StaffHistory[]>([]);
  const [databaseMode, setDatabaseMode] = useState<"mock" | "postgres">("mock");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [userId, setUserId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [roleLabel, setRoleLabel] = useState("Staff");
  const [accessLevel, setAccessLevel] = useState("staff");
  const [permissions, setPermissions] = useState<string[]>(["tickets.view"]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/staff`, { cache: "no-store" });
      if (!res.ok) throw new Error("Unable to load staff access records.");
      const data = await res.json();
      setStaff(Array.isArray(data.staff) ? data.staff : []);
      setHistory(Array.isArray(data.history) ? data.history : []);
      setDatabaseMode(data.databaseMode === "postgres" ? "postgres" : "mock");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Load failed.", "error");
    } finally {
      setLoading(false);
    }
  }, [guildId, notify]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const togglePerm = (perm: string) => {
    setPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/staff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, displayName, roleLabel, accessLevel, permissions }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not grant staff access.");
      notify("Website staff access saved.", "success");
      setUserId("");
      setDisplayName("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save staff access.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (member: StaffMember) => {
    const ok = await confirmAction({
      title: `Revoke dashboard access for ${member.display_name || member.user_id}?`,
      message: "This removes website dashboard permissions only. Their Discord roles remain untouched.",
      confirmLabel: "Revoke access",
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(
        `/api/v1/guild/${guildId}/staff?userId=${encodeURIComponent(member.user_id)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not revoke access.");
      notify("Staff access revoked.", "success");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Revoke failed.", "error");
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--glass-panel-bg)] px-4 py-3 text-xs leading-relaxed text-[var(--muted)]">
        Website staff access is separated from Discord server roles. Granting dashboard permissions here never modifies Discord Administrator permissions.
        {databaseMode === "mock" ? " Database mock mode is currently active." : ""}
      </div>

      <form
        onSubmit={handleGrant}
        className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Grant website access</h3>
            <p className="mt-1 text-xs text-[var(--muted)]">Assign scoped dashboard permissions by Discord user ID.</p>
          </div>
          <Shield size={18} className="text-[var(--muted)]" />
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
            Discord user ID
            <input
              required
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              placeholder="17–20 digit user ID"
              className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 font-mono text-sm text-[var(--foreground)]"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
            Display label
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Optional name"
              className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
            Role label
            <input
              value={roleLabel}
              onChange={(e) => setRoleLabel(e.target.value)}
              className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
            Access level
            <select
              value={accessLevel}
              onChange={(e) => setAccessLevel(e.target.value)}
              className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
            >
              <option value="viewer">Viewer</option>
              <option value="staff">Staff</option>
              <option value="manager">Manager</option>
              <option value="admin">Admin</option>
            </select>
          </label>
        </div>

        <div className="mt-4">
          <span className="text-xs text-[var(--muted)]">Scoped dashboard permissions</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {permissionOptions.map((perm) => (
              <button
                key={perm}
                type="button"
                onClick={() => togglePerm(perm)}
                className={`rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition-colors ${
                  permissions.includes(perm)
                    ? "border-indigo-500/50 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                    : "border-[var(--border)] bg-[var(--glass-subtle-bg)] text-[var(--muted)]"
                }`}
              >
                {perm}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button type="submit" disabled={saving} className="primary-button">
            <UserPlus size={14} />
            {saving ? "Saving..." : "Save staff access"}
          </button>
        </div>
      </form>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-4">
          <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Active &amp; past staff</h3>
          <button type="button" onClick={() => void load()} className="subtle-button">
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
        {staff.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--muted)]">No delegated website staff records yet.</p>
        ) : (
          <div className="ticket-table-wrap mt-4">
            <table className="ticket-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Level</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <div className="font-medium">{m.display_name || "—"}</div>
                      <div className="font-mono text-[11px] text-[var(--muted)]">{m.user_id}</div>
                    </td>
                    <td>{m.role_label}</td>
                    <td>{m.access_level}</td>
                    <td>{m.status}</td>
                    <td>
                      {m.status === "active" ? (
                        <button
                          type="button"
                          onClick={() => void handleRevoke(m)}
                          className="icon-button danger"
                          aria-label={`Revoke ${m.user_id}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      ) : (
                        <span className="text-xs text-[var(--muted)]">Revoked</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
        <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Access history</h3>
        {history.length === 0 ? (
          <p className="mt-3 text-xs text-[var(--muted)]">No staff permission changes logged yet.</p>
        ) : (
          <div className="mt-3 divide-y divide-[var(--border)] text-xs">
            {history.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="font-medium text-[var(--foreground)]">
                  {h.action} · <code className="font-mono">{h.target}</code>
                </span>
                <span className="font-mono text-[var(--muted)] tabular-nums">
                  {new Date(h.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
