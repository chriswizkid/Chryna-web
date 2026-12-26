"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bot,
  Moon,
  Power,
  RefreshCw,
  ScrollText,
  Server,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useTheme } from "@/components/providers/theme-provider";
import { useFeedback } from "@/components/ui/feedback";

type OwnerTab = "overview" | "bots" | "access" | "hosting" | "logs" | "settings";

type OverviewData = {
  counts: {
    ownersConfigured: number;
    maxOwners: number;
    websiteAdmins: number;
    registeredBots: number;
    hostingAccessUsers: number;
  };
  hosting: {
    configured: boolean;
    connected: boolean;
    state: string;
    message?: string;
    error?: string;
  };
  botConnectionState: string;
  integrations: Record<string, boolean>;
};

type BotRecord = {
  id: string;
  name: string;
  client_id: string;
  description: string;
  visibility: string;
  status: string;
  created_at: string;
};

type AccessEntry = {
  user_id: string;
  granted_by: string;
  created_at: string;
};

type LogEntry = {
  id: string;
  category: string;
  level: string;
  message: string;
  created_at: string;
};

type AuditEntry = {
  id: string;
  guild_id: string | null;
  actor_id: string;
  action: string;
  target: string;
  severity: string;
  created_at: string;
};

const tabs: Array<{ id: OwnerTab; label: string; icon: typeof ShieldCheck }> = [
  { id: "overview", label: "Overview", icon: ShieldCheck },
  { id: "bots", label: "Registered Bots", icon: Bot },
  { id: "access", label: "Access & Admins", icon: UserPlus },
  { id: "hosting", label: "Bot Hosting", icon: Server },
  { id: "logs", label: "Logs & Audit", icon: ScrollText },
  { id: "settings", label: "Platform Settings", icon: Settings },
];

export default function OwnerPanel({
  user,
}: {
  user: { username: string; avatar: string | null; id: string };
}) {
  const { theme, toggleTheme } = useTheme();
  const { notify, confirmAction } = useFeedback();
  const [tab, setTab] = useState<OwnerTab>("overview");
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [bots, setBots] = useState<BotRecord[]>([]);
  const [admins, setAdmins] = useState<AccessEntry[]>([]);
  const [botManagers, setBotManagers] = useState<AccessEntry[]>([]);
  const [hostingUsers, setHostingUsers] = useState<AccessEntry[]>([]);
  const [ownersCount, setOwnersCount] = useState(0);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [logCategory, setLogCategory] = useState("all");
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [hostingData, setHostingData] = useState<{
    hosting: OverviewData["hosting"];
    botConnectionState: string;
    botError: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const [botName, setBotName] = useState("");
  const [botClientId, setBotClientId] = useState("");
  const [botDesc, setBotDesc] = useState("");
  const [botVisibility, setBotVisibility] = useState("private");
  const [accessRole, setAccessRole] = useState<"admin" | "bot_management" | "hosting">("admin");
  const [accessUserId, setAccessUserId] = useState("");

  const loadTab = useCallback(async (current: OwnerTab) => {
    setLoading(true);
    try {
      if (current === "overview") {
        const res = await fetch("/api/v1/owner/overview", { cache: "no-store" });
        if (res.ok) setOverview(await res.json());
      } else if (current === "bots") {
        const res = await fetch("/api/v1/owner/bots", { cache: "no-store" });
        if (res.ok) {
          const d = await res.json();
          setBots(Array.isArray(d.bots) ? d.bots : []);
        }
      } else if (current === "access") {
        const res = await fetch("/api/v1/owner/access", { cache: "no-store" });
        if (res.ok) {
          const d = await res.json();
          setAdmins(d.admins ?? []);
          setBotManagers(d.botManagers ?? []);
          setHostingUsers(d.hostingUsers ?? []);
          setOwnersCount(Number(d.ownersCount ?? 0));
        }
      } else if (current === "hosting") {
        const res = await fetch("/api/v1/owner/hosting", { cache: "no-store" });
        if (res.ok) setHostingData(await res.json());
      } else if (current === "logs") {
        const res = await fetch(`/api/v1/owner/logs?category=${logCategory}`, { cache: "no-store" });
        if (res.ok) {
          const d = await res.json();
          setLogs(d.logs ?? []);
          setAudit(d.audit ?? []);
        }
      } else if (current === "settings") {
        const res = await fetch("/api/v1/owner/settings", { cache: "no-store" });
        if (res.ok) {
          const d = await res.json();
          setSettings(d.settings ?? {});
        }
      }
    } finally {
      setLoading(false);
    }
  }, [logCategory]);

  useEffect(() => {
    void Promise.resolve().then(() => loadTab(tab));
  }, [tab, loadTab]);

  const registerBot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/v1/owner/bots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: botName,
          clientId: botClientId,
          description: botDesc,
          visibility: botVisibility,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Could not register bot.");
      notify("Bot registered.", "success");
      setBotName("");
      setBotClientId("");
      setBotDesc("");
      await loadTab("bots");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Register failed.", "error");
    }
  };

  const removeBot = async (bot: BotRecord) => {
    const ok = await confirmAction({
      title: `Remove "${bot.name}"?`,
      message: "This deletes the bot registration record from the platform.",
      confirmLabel: "Remove bot",
      danger: true,
    });
    if (!ok) return;
    const res = await fetch(`/api/v1/owner/bots?id=${encodeURIComponent(bot.id)}`, {
      method: "DELETE",
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return notify(d.error || "Remove failed.", "error");
    notify("Bot removed.", "success");
    await loadTab("bots");
  };

  const grantAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/owner/access", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: accessRole, userId: accessUserId }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return notify(d.error || "Could not grant access.", "error");
    notify("Access updated.", "success");
    setAccessUserId("");
    await loadTab("access");
  };

  const revokeAccess = async (role: string, targetId: string) => {
    const ok = await confirmAction({
      title: "Revoke platform access?",
      message: `Remove ${role} access for ${targetId}.`,
      confirmLabel: "Revoke",
      danger: true,
    });
    if (!ok) return;
    const res = await fetch(
      `/api/v1/owner/access?role=${encodeURIComponent(role)}&userId=${encodeURIComponent(targetId)}`,
      { method: "DELETE" }
    );
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return notify(d.error || "Revoke failed.", "error");
    notify("Access revoked.", "success");
    await loadTab("access");
  };

  const runPowerAction = async (action: "start" | "stop" | "restart") => {
    const ok = await confirmAction({
      title: `Confirm bot ${action}?`,
      message: `Send a ${action} request to your configured Wispbyte hosting API.`,
      confirmLabel: `Run ${action}`,
      danger: action === "stop",
    });
    if (!ok) return;
    const res = await fetch("/api/v1/owner/hosting", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return notify(d.error || d.message || "Hosting action unavailable.", "error");
    notify(`Bot ${action} request dispatched.`, "success");
    await loadTab("hosting");
  };

  const toggleSetting = async (key: string, current: unknown) => {
    const next = !Boolean(current);
    const res = await fetch("/api/v1/owner/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, value: next }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return notify(d.error || "Could not update setting.", "error");
    notify("Platform setting updated.", "success");
    await loadTab("settings");
  };

  return (
    <div className="min-h-screen bg-[var(--glass-bg-canvas)] text-[var(--foreground)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--glass-chrome-bg)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 md:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/servers"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] no-underline hover:border-indigo-500/40"
            >
              <ArrowLeft size={14} /> Servers
            </Link>
            <span className="text-sm font-bold tracking-tight">Owner Administration</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-[var(--muted)] sm:inline">{user.username}</span>
            <button
              type="button"
              onClick={toggleTheme}
              className="icon-button"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-10 md:px-8">
        <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-3">
          {tabs.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === item.id
                    ? "bg-indigo-600 text-white"
                    : "text-[var(--muted)] hover:bg-[var(--glass-subtle-bg)] hover:text-[var(--foreground)]"
                }`}
              >
                <Icon size={14} /> {item.label}
              </button>
            );
          })}
        </div>

        <div className="mt-6 space-y-5">
          {tab === "overview" && (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5">
                  <div className="text-xs text-[var(--muted)]">Verified owners</div>
                  <div className="mt-2 font-mono text-2xl font-bold tabular-nums">
                    {overview?.counts.ownersConfigured ?? 0} / 3
                  </div>
                </div>
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5">
                  <div className="text-xs text-[var(--muted)]">Website admins</div>
                  <div className="mt-2 font-mono text-2xl font-bold tabular-nums">
                    {overview?.counts.websiteAdmins ?? 0}
                  </div>
                </div>
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5">
                  <div className="text-xs text-[var(--muted)]">Registered bots</div>
                  <div className="mt-2 font-mono text-2xl font-bold tabular-nums">
                    {overview?.counts.registeredBots ?? 0}
                  </div>
                </div>
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5">
                  <div className="text-xs text-[var(--muted)]">Wispbyte bot host</div>
                  <div className="mt-2 text-base font-semibold">
                    {overview?.hosting.state ?? "unknown"}
                  </div>
                </div>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Raw owner IDs are never sent to the browser. Website runs on Cloudflare; bot runs on Wispbyte. Bot status ({overview?.botConnectionState ?? "unknown"}) and hosting API status are tracked independently.
              </p>
            </>
          )}

          {tab === "bots" && (
            <div className="space-y-5">
              <form
                onSubmit={registerBot}
                className="grid gap-4 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 md:grid-cols-2"
              >
                <input
                  required
                  value={botName}
                  onChange={(e) => setBotName(e.target.value)}
                  placeholder="Bot name"
                  className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
                />
                <input
                  required
                  value={botClientId}
                  onChange={(e) => setBotClientId(e.target.value)}
                  placeholder="Discord Application Client ID"
                  className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 font-mono text-sm text-[var(--foreground)]"
                />
                <input
                  value={botDesc}
                  onChange={(e) => setBotDesc(e.target.value)}
                  placeholder="Short description"
                  className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
                />
                <select
                  value={botVisibility}
                  onChange={(e) => setBotVisibility(e.target.value)}
                  className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
                >
                  <option value="private">Private</option>
                  <option value="public">Public</option>
                  <option value="internal">Internal</option>
                </select>
                <div className="flex justify-end md:col-span-2">
                  <button type="submit" className="primary-button">Register bot</button>
                </div>
              </form>

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6">
                {bots.length === 0 ? (
                  <p className="text-sm text-[var(--muted)]">No registered bots found.</p>
                ) : (
                  <div className="divide-y divide-[var(--border)]">
                    {bots.map((b) => (
                      <div key={b.id} className="flex items-center justify-between gap-4 py-3">
                        <div>
                          <div className="text-sm font-semibold">{b.name} · <span className="text-xs font-normal text-[var(--muted)]">{b.visibility}</span></div>
                          <div className="font-mono text-xs text-[var(--muted)]">{b.client_id}</div>
                        </div>
                        <button type="button" onClick={() => void removeBot(b)} className="icon-button danger" aria-label={`Remove ${b.name}`}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "access" && (
            <div className="space-y-5">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--glass-panel-bg)] px-4 py-3 text-xs text-[var(--muted)]">
                Platform enforces a maximum of 3 owner accounts ({ownersCount}/3 currently configured). Owner IDs remain server-side only.
              </div>
              <form onSubmit={grantAccess} className="flex flex-wrap gap-3 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6">
                <select
                  value={accessRole}
                  onChange={(e) => setAccessRole(e.target.value as typeof accessRole)}
                  className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
                >
                  <option value="admin">Website Administrator</option>
                  <option value="bot_management">Bot Management Access</option>
                  <option value="hosting">Hosting Access</option>
                </select>
                <input
                  required
                  value={accessUserId}
                  onChange={(e) => setAccessUserId(e.target.value)}
                  placeholder="Discord User ID (17–20 digits)"
                  className="min-w-[220px] flex-1 rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 font-mono text-sm text-[var(--foreground)]"
                />
                <button type="submit" className="primary-button">Grant access</button>
              </form>

              {[
                { title: "Website Administrators", role: "admin", list: admins },
                { title: "Bot Management Access", role: "bot_management", list: botManagers },
                { title: "Hosting Access", role: "hosting", list: hostingUsers },
              ].map((section) => (
                <div key={section.role} className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6">
                  <h3 className="m-0 text-sm font-semibold">{section.title}</h3>
                  {section.list.length === 0 ? (
                    <p className="mt-2 text-xs text-[var(--muted)]">No entries.</p>
                  ) : (
                    <div className="mt-3 divide-y divide-[var(--border)]">
                      {section.list.map((entry) => (
                        <div key={entry.user_id} className="flex items-center justify-between py-2.5 text-xs">
                          <span className="font-mono">{entry.user_id}</span>
                          <button type="button" onClick={() => void revokeAccess(section.role, entry.user_id)} className="text-rose-500 hover:underline">
                            Revoke
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === "hosting" && (
            <div className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                    Wispbyte Bot Host
                  </div>
                  <div className="mt-2 text-xl font-bold">{hostingData?.hosting.state ?? "not_configured"}</div>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Website runs on Cloudflare · Bot runs on Wispbyte. Remote power controls are optional and only active when <code className="font-mono">HOSTING_API_URL</code>, <code className="font-mono">HOSTING_API_KEY</code>, and <code className="font-mono">HOSTING_SERVER_ID</code> are set.
                  </p>
                  {hostingData?.hosting.error && (
                    <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">{hostingData.hosting.error}</p>
                  )}
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                    Discord Bot API Status
                  </div>
                  <div className="mt-2 text-xl font-bold">{hostingData?.botConnectionState ?? "not_configured"}</div>
                  <p className="mt-1 text-xs text-[var(--muted)]">Reported independently from container hosting.</p>
                  {hostingData?.botError && (
                    <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">{hostingData.botError}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-3 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6">
                <button type="button" onClick={() => void runPowerAction("start")} className="primary-button">
                  <Power size={14} /> Start
                </button>
                <button type="button" onClick={() => void runPowerAction("restart")} className="subtle-button">
                  <RefreshCw size={14} /> Restart
                </button>
                <button type="button" onClick={() => void runPowerAction("stop")} className="subtle-button text-rose-500">
                  <Power size={14} /> Stop
                </button>
              </div>
            </div>
          )}

          {tab === "logs" && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <select
                  value={logCategory}
                  onChange={(e) => setLogCategory(e.target.value)}
                  className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs text-[var(--foreground)]"
                >
                  <option value="all">All categories</option>
                  <option value="system">System</option>
                  <option value="error">Error</option>
                  <option value="report">Report</option>
                  <option value="hosting">Hosting</option>
                </select>
                <button type="button" onClick={() => void loadTab("logs")} className="subtle-button">
                  <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
                </button>
              </div>

              <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6">
                <h3 className="m-0 text-sm font-semibold">System &amp; error logs</h3>
                {logs.length === 0 ? (
                  <p className="mt-3 text-xs text-[var(--muted)]">No system logs recorded yet.</p>
                ) : (
                  <div className="mt-3 divide-y divide-[var(--border)] text-xs">
                    {logs.map((l) => (
                      <div key={l.id} className="py-2.5">
                        <span className="font-mono text-[var(--muted)]">{l.category} · {l.level}</span>
                        <p className="mt-0.5 text-[var(--foreground)]">{l.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6">
                <h3 className="m-0 text-sm font-semibold">Audit logs</h3>
                {audit.length === 0 ? (
                  <p className="mt-3 text-xs text-[var(--muted)]">No audit events recorded yet.</p>
                ) : (
                  <div className="mt-3 divide-y divide-[var(--border)] text-xs">
                    {audit.map((a) => (
                      <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <span><strong>{a.action}</strong> · {a.target}</span>
                        <span className="font-mono text-[var(--muted)] tabular-nums">
                          {new Date(a.created_at).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === "settings" && (
            <div className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6">
              {[
                { key: "maintenanceMode", label: "Maintenance mode" },
                { key: "allowNewRegistrations", label: "Allow new bot registrations" },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] px-4 py-3 text-sm"
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings[item.key])}
                    onChange={() => void toggleSetting(item.key, settings[item.key])}
                    className="h-4 w-4 accent-indigo-600"
                  />
                </label>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
