"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Save, CheckCircle2, MinusCircle } from "lucide-react";
import GeneralSettingsPage from "@/components/dashboard/general-settings-page";
import FeaturesPage from "@/components/dashboard/features-page";
import { useFeedback } from "@/components/ui/feedback";

type SyncJob = {
  id: string;
  resource: string;
  action: string;
  status: string;
  last_error: string | null;
  created_at: string;
  synced_at: string | null;
};

type SettingsData = {
  preferences: Record<string, unknown>;
  notifications: {
    syncFailures?: boolean;
    moderationAlerts?: boolean;
    ticketAlerts?: boolean;
  };
  logging: {
    retainAuditDays?: number;
  };
  plan: "free" | "premium";
  limits: {
    customCommands: number;
    roleManagers: number;
    ticketQuestions: number;
  };
  integrations: {
    mockMode: boolean;
    databaseConfigured: boolean;
    discordOAuthConfigured: boolean;
    discordBotTokenConfigured: boolean;
    botApiConfigured: boolean;
    hostingConfigured: boolean;
    ownerIdsConfigured: boolean;
  };
  syncJobs: SyncJob[];
};

const tabs = [
  { id: "general", label: "General" },
  { id: "modules", label: "Features & Permissions" },
  { id: "notifications", label: "Notifications" },
  { id: "logging", label: "Logging" },
  { id: "limits", label: "Premium & Limits" },
  { id: "sync", label: "Integrations & Sync" },
] as const;

type TabId = (typeof tabs)[number]["id"];

export default function SettingsPage({ guildId }: { guildId: string }) {
  const { notify } = useFeedback();
  const [tab, setTab] = useState<TabId>("general");
  const [data, setData] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [notifications, setNotifications] = useState({
    syncFailures: true,
    moderationAlerts: true,
    ticketAlerts: true,
  });
  const [retainAuditDays, setRetainAuditDays] = useState(30);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/settings`, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load settings.");
      const json: SettingsData = await res.json();
      setData(json);
      setNotifications({
        syncFailures: json.notifications?.syncFailures !== false,
        moderationAlerts: json.notifications?.moderationAlerts !== false,
        ticketAlerts: json.notifications?.ticketAlerts !== false,
      });
      setRetainAuditDays(Number(json.logging?.retainAuditDays ?? 30));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to load settings.", "error");
    } finally {
      setLoading(false);
    }
  }, [guildId, notify]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const saveExtra = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferences: data?.preferences ?? {},
          notifications,
          logging: { retainAuditDays },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not save settings.");
      notify("Server settings saved.", "success");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Save failed.", "error");
    } finally {
      setSaving(false);
    }
  };

  const triggerSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/sync`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Sync unavailable.");
      notify(json.message || "Synchronization requested.", "success");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Sync unavailable.", "info");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-3">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === item.id
                ? "bg-indigo-600 text-white"
                : "text-[var(--muted)] hover:bg-[var(--glass-subtle-bg)] hover:text-[var(--foreground)]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "general" && <GeneralSettingsPage guildId={guildId} />}
      {tab === "modules" && <FeaturesPage guildId={guildId} />}

      {tab === "notifications" && (
        <section className="max-w-2xl space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
          <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Notifications</h3>
          {[
            { key: "syncFailures" as const, label: "Configuration sync failures" },
            { key: "moderationAlerts" as const, label: "Moderation action alerts" },
            { key: "ticketAlerts" as const, label: "New ticket intake alerts" },
          ].map((row) => (
            <label
              key={row.key}
              className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] px-4 py-3 text-sm text-[var(--foreground)]"
            >
              <span>{row.label}</span>
              <input
                type="checkbox"
                checked={notifications[row.key]}
                onChange={(e) =>
                  setNotifications((prev) => ({ ...prev, [row.key]: e.target.checked }))
                }
                className="h-4 w-4 accent-indigo-600"
              />
            </label>
          ))}
          <div className="flex justify-end">
            <button type="button" onClick={() => void saveExtra()} disabled={saving} className="primary-button">
              <Save size={14} /> {saving ? "Saving..." : "Save preferences"}
            </button>
          </div>
        </section>
      )}

      {tab === "logging" && (
        <section className="max-w-2xl space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
          <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Logging &amp; retention</h3>
          <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
            Retain dashboard audit logs (days)
            <input
              type="number"
              min={7}
              max={365}
              value={retainAuditDays}
              onChange={(e) => setRetainAuditDays(Number(e.target.value) || 30)}
              className="max-w-[180px] rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 font-mono text-sm text-[var(--foreground)]"
            />
          </label>
          <div className="flex justify-end">
            <button type="button" onClick={() => void saveExtra()} disabled={saving} className="primary-button">
              <Save size={14} /> {saving ? "Saving..." : "Save retention"}
            </button>
          </div>
        </section>
      )}

      {tab === "limits" && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
          <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">
            Plan: {data?.plan === "premium" ? "Premium" : "Standard"}
          </h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] p-4">
              <div className="text-xs text-[var(--muted)]">Custom commands</div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--foreground)]">
                {data?.limits.customCommands ?? 25}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] p-4">
              <div className="text-xs text-[var(--muted)]">Delegated role managers</div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--foreground)]">
                {data?.limits.roleManagers ?? 6}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] p-4">
              <div className="text-xs text-[var(--muted)]">Questions per ticket panel</div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--foreground)]">
                {data?.limits.ticketQuestions ?? 12}
              </div>
            </div>
          </div>
        </section>
      )}

      {tab === "sync" && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Integration readiness</h3>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Live server configuration flags without revealing credentials.
                </p>
              </div>
              <button type="button" onClick={() => void triggerSync()} disabled={syncing} className="primary-button">
                <RefreshCw size={13} className={syncing ? "animate-spin" : ""} />
                Retry sync
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {data?.integrations &&
                Object.entries({
                  "Database (PostgreSQL)": data.integrations.databaseConfigured,
                  "Discord OAuth2": data.integrations.discordOAuthConfigured,
                  "Discord Bot Token": data.integrations.discordBotTokenConfigured,
                  "Bot Control API": data.integrations.botApiConfigured,
                  "Bot Host API (Wispbyte · Optional)": data.integrations.hostingConfigured,
                }).map(([label, ok]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] px-4 py-3 text-xs"
                  >
                    <span className="flex items-center gap-2 font-medium text-[var(--foreground)]">
                      {ok ? (
                        <CheckCircle2 size={14} className="text-emerald-500" />
                      ) : (
                        <MinusCircle size={14} className="text-[var(--muted)]" />
                      )}
                      {label}
                    </span>
                    <span className={ok ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
                      {ok ? "Configured" : "Not configured"}
                    </span>
                  </div>
                ))}
            </div>
          </section>

          <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
            <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">
              How website changes reach the Wispbyte bot
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
              Every change you save on this website is written to PostgreSQL and queued in{" "}
              <code className="font-mono text-[11px] text-[var(--foreground)]">sync_jobs</code>.
              For changes to take effect on your Wispbyte bot, connect one or both of these:
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] p-4 text-xs">
                <div className="font-semibold text-[var(--foreground)]">1. Shared PostgreSQL (Recommended)</div>
                <p className="mt-1 leading-relaxed text-[var(--muted)]">
                  Set the exact same{" "}
                  <code className="font-mono text-[11px] text-[var(--foreground)]">DATABASE_URL</code>{" "}
                  in Cloudflare Workers and Wispbyte so the bot reads updated{" "}
                  <code className="font-mono text-[11px] text-[var(--foreground)]">guild_configs</code>{" "}
                  directly.
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] p-4 text-xs">
                <div className="font-semibold text-[var(--foreground)]">2. Pull / Push Sync API</div>
                <p className="mt-1 leading-relaxed text-[var(--muted)]">
                  Set{" "}
                  <code className="font-mono text-[11px] text-[var(--foreground)]">CHRYNA_BOT_API_TOKEN</code>{" "}
                  and have the bot poll{" "}
                  <code className="font-mono text-[11px] text-[var(--foreground)]">GET /api/v1/bot/sync</code>{" "}
                  (and acknowledge with{" "}
                  <code className="font-mono text-[11px] text-[var(--foreground)]">POST</code>). If your bot also
                  has a public URL, set{" "}
                  <code className="font-mono text-[11px] text-[var(--foreground)]">CHRYNA_BOT_API_URL</code>{" "}
                  for instant push.
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
            <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Recent sync jobs</h3>
            {loading ? (
              <p className="mt-3 text-xs text-[var(--muted)]">Loading...</p>
            ) : !data?.syncJobs.length ? (
              <p className="mt-3 text-xs text-[var(--muted)]">No synchronization jobs recorded yet.</p>
            ) : (
              <div className="ticket-table-wrap mt-4">
                <table className="ticket-table">
                  <thead>
                    <tr>
                      <th>Resource</th>
                      <th>Action</th>
                      <th>Status</th>
                      <th>Error</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.syncJobs.map((j) => (
                      <tr key={j.id}>
                        <td>{j.resource}</td>
                        <td>{j.action}</td>
                        <td>{j.status}</td>
                        <td>{j.last_error || "—"}</td>
                        <td className="font-mono tabular-nums">{new Date(j.created_at).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
