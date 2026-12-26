"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bot,
  Crown,
  Moon,
  Power,
  RefreshCw,
  ScrollText,
  Server,
  Settings,
  Shield,
  ShieldCheck,
  Star,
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

type StaffPermission = {
  user_id: string;
  display_name: string | null;
  role_label: string;
  role_tier: "owner" | "admin" | "manager" | "staff" | "viewer";
  can_staff_chat: boolean;
  can_announcements: boolean;
  can_manage_bot: boolean;
  can_manage_hosting: boolean;
  updated_at?: string;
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
  const [staffPermissions, setStaffPermissions] = useState<StaffPermission[]>([]);
  const [accessDbMode, setAccessDbMode] = useState<"mock" | "postgres" | null>(null);
  const [accessDbReason, setAccessDbReason] = useState<string>("");
  const [staffPermissionsReady, setStaffPermissionsReady] = useState<boolean>(true);
  const [staffPermissionsError, setStaffPermissionsError] = useState<string>("");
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

  const [staffUserId, setStaffUserId] = useState("");
  const [staffDisplayName, setStaffDisplayName] = useState("");
  const [staffRoleLabel, setStaffRoleLabel] = useState("Website Staff");
  const [staffRoleTier, setStaffRoleTier] = useState<StaffPermission["role_tier"]>("staff");
  const [staffCanChat, setStaffCanChat] = useState(true);
  const [staffCanAnnounce, setStaffCanAnnounce] = useState(false);
  const [staffCanBot, setStaffCanBot] = useState(false);
  const [staffCanHost, setStaffCanHost] = useState(false);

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
          setStaffPermissions(Array.isArray(d.staffPermissions) ? d.staffPermissions : []);
          setAccessDbMode(d.databaseMode === "postgres" ? "postgres" : "mock");
          setAccessDbReason(typeof d.databaseReason === "string" ? d.databaseReason : "");
          setStaffPermissionsReady(d.staffPermissionsReady !== false);
          setStaffPermissionsError(typeof d.staffPermissionsError === "string" ? d.staffPermissionsError : "");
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

  const saveWebsiteStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/owner/access", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role: "website_staff",
        userId: staffUserId,
        displayName: staffDisplayName,
        roleLabel: staffRoleLabel,
        roleTier: staffRoleTier,
        canStaffChat: staffCanChat,
        canAnnouncements: staffCanAnnounce,
        canManageBot: staffCanBot,
        canManageHosting: staffCanHost,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return notify(d.error || "Could not save staff permissions.", "error");
    notify("Website staff permissions & badge saved.", "success");
    setStaffUserId("");
    setStaffDisplayName("");
    await loadTab("access");
  };

  const toggleStaffPermission = async (
    member: StaffPermission,
    field: "can_staff_chat" | "can_announcements" | "can_manage_bot" | "can_manage_hosting",
  ) => {
    const keyMap = {
      can_staff_chat: "canStaffChat",
      can_announcements: "canAnnouncements",
      can_manage_bot: "canManageBot",
      can_manage_hosting: "canManageHosting",
    } as const;
    const nextVal = !member[field];
    const res = await fetch("/api/v1/owner/access", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: member.user_id,
        [keyMap[field]]: nextVal,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return notify(d.error || "Update failed.", "error");
    setStaffPermissions((prev) =>
      prev.map((m) => (m.user_id === member.user_id ? { ...m, [field]: nextVal } : m)),
    );
    notify("Permission updated.", "success");
  };

  const revokeWebsiteStaff = async (member: StaffPermission) => {
    const ok = await confirmAction({
      title: `Remove website staff "${member.display_name || member.user_id}"?`,
      message: "This revokes their Staff Chat, Announcements, and custom staff badge permissions.",
      confirmLabel: "Remove staff",
      danger: true,
    });
    if (!ok) return;
    const res = await fetch(
      `/api/v1/owner/access?role=website_staff&userId=${encodeURIComponent(member.user_id)}`,
      { method: "DELETE" },
    );
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return notify(d.error || "Remove failed.", "error");
    notify("Website staff member removed.", "success");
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
                Platform enforces a maximum of 3 owner accounts ({ownersCount}/3 currently configured). Owner IDs remain server-side only. Use the Website Staff Permissions form below to grant <strong className="text-[var(--foreground)]">Staff Chat</strong>, <strong className="text-[var(--foreground)]">Announcements</strong>, and custom staff badges shown beside their name.
              </div>

              {/* Editable Website Staff Permissions & Badge Manager */}
              <form
                onSubmit={saveWebsiteStaff}
                className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6"
              >
                <div>
                  <h3 className="m-0 text-sm font-semibold">Website Staff Permissions &amp; Badges</h3>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Add or update a website staff member. Anyone given Staff Chat access gets their staff logo and role name beside their name in Staff Chat.
                  </p>
                </div>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                  <input
                    required
                    value={staffUserId}
                    onChange={(e) => setStaffUserId(e.target.value)}
                    placeholder="Discord User ID (17–20 digits)"
                    className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 font-mono text-xs text-[var(--foreground)]"
                  />
                  <input
                    value={staffDisplayName}
                    onChange={(e) => setStaffDisplayName(e.target.value)}
                    placeholder="Display name (optional)"
                    maxLength={64}
                    className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs text-[var(--foreground)]"
                  />
                  <input
                    required
                    value={staffRoleLabel}
                    onChange={(e) => setStaffRoleLabel(e.target.value)}
                    placeholder="Badge label (e.g. Head Staff)"
                    maxLength={32}
                    className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs text-[var(--foreground)]"
                  />
                  <select
                    value={staffRoleTier}
                    onChange={(e) => setStaffRoleTier(e.target.value as StaffPermission["role_tier"])}
                    className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs text-[var(--foreground)]"
                  >
                    <option value="staff">Badge: Staff (Shield)</option>
                    <option value="manager">Badge: Manager (Star)</option>
                    <option value="admin">Badge: Admin (Verified)</option>
                    <option value="owner">Badge: Owner (Crown)</option>
                    <option value="viewer">Badge: Viewer (Read-only)</option>
                  </select>
                </div>

                <div className="flex flex-wrap gap-3 text-xs">
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--glass-subtle-bg)] px-3 py-2">
                    <input type="checkbox" checked={staffCanChat} onChange={(e) => setStaffCanChat(e.target.checked)} className="accent-indigo-600" />
                    See Website Staff Chat
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--glass-subtle-bg)] px-3 py-2">
                    <input type="checkbox" checked={staffCanAnnounce} onChange={(e) => setStaffCanAnnounce(e.target.checked)} className="accent-indigo-600" />
                    Manage Announcements
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--glass-subtle-bg)] px-3 py-2">
                    <input type="checkbox" checked={staffCanBot} onChange={(e) => setStaffCanBot(e.target.checked)} className="accent-indigo-600" />
                    Bot Management
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--glass-subtle-bg)] px-3 py-2">
                    <input type="checkbox" checked={staffCanHost} onChange={(e) => setStaffCanHost(e.target.checked)} className="accent-indigo-600" />
                    Hosting Controls
                  </label>
                </div>

                <div className="flex justify-end">
                  <button type="submit" className="primary-button">Save staff permissions</button>
                </div>
              </form>

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6">
                <h3 className="m-0 text-sm font-semibold">Website Staff ({staffPermissions.length})</h3>
                {staffPermissions.length === 0 ? (
                  <p className="mt-2 text-xs text-[var(--muted)]">
                    {accessDbMode === "mock"
                      ? accessDbReason || "Database is not connected yet. Add DATABASE_URL in Cloudflare Worker environment variables and redeploy."
                      : !staffPermissionsReady
                        ? staffPermissionsError || "The website_staff_permissions table is missing on this Neon branch. Run migrations/010_website_staff_permissions.sql."
                        : "No custom website staff entries yet. Add a Discord user ID above to grant permissions and a custom staff badge."}
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-[var(--border)]">
                    {staffPermissions.map((m) => {
                      const BadgeIcon =
                        m.role_tier === "owner"
                          ? Crown
                          : m.role_tier === "admin"
                            ? ShieldCheck
                            : m.role_tier === "manager"
                              ? Star
                              : Shield;
                      return (
                        <div key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-[var(--foreground)]">
                                {m.display_name || m.user_id}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-md border border-indigo-500/35 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-700 dark:text-indigo-300">
                                <BadgeIcon size={10} />
                                {m.role_label}
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] text-[var(--muted)]">{m.user_id}</div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {([
                              ["can_staff_chat", "Staff Chat"],
                              ["can_announcements", "Announcements"],
                              ["can_manage_bot", "Bot"],
                              ["can_manage_hosting", "Hosting"],
                            ] as const).map(([field, label]) => (
                              <label
                                key={field}
                                className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] ${
                                  m[field]
                                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                    : "border-[var(--border)] bg-[var(--glass-subtle-bg)] text-[var(--muted)]"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={m[field]}
                                  onChange={() => void toggleStaffPermission(m, field)}
                                  className="accent-emerald-600"
                                />
                                {label}
                              </label>
                            ))}
                            <button
                              type="button"
                              onClick={() => void revokeWebsiteStaff(m)}
                              className="ml-1 rounded p-1 text-rose-500 hover:bg-rose-500/10"
                              title="Remove website staff"
                              aria-label={`Remove ${m.display_name || m.user_id}`}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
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
