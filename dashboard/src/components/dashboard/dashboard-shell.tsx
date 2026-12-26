"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { DiscordUser } from "@/lib/discord-auth";
import { useTheme } from "@/components/providers/theme-provider";
import ServerManagementPage from "@/components/dashboard/server-management-page";
import TicketsPage from "@/components/dashboard/tickets-page";
import WelcomePage from "@/components/dashboard/welcome-page";
import ModerationPage from "@/components/dashboard/moderation-page";
import CommandsPage from "@/components/dashboard/commands-page";
import AutoModPage from "@/components/dashboard/automod-page";
import BackupPage from "@/components/dashboard/backup-page";
import RolesPage from "@/components/dashboard/roles-page";
import CustomCommandsPage from "@/components/dashboard/custom-commands-page";
import WebhooksPage from "@/components/dashboard/webhooks-page";
import StaffPage from "@/components/dashboard/staff-page";
import StaffChatPage from "@/components/dashboard/staff-chat-page";
import AnnouncementsPage from "@/components/dashboard/announcements-page";
import AnalyticsPage from "@/components/dashboard/analytics-page";
import SettingsPage from "@/components/dashboard/settings-page";
import {
  Activity,
  Archive,
  BarChart3,
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Command,
  Gauge,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  MessageSquareText,
  Moon,
  Search,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Ticket,
  UserCog,
  Users,
  Webhook,
  X,
} from "lucide-react";

const navigation = [
  {
    label: "WORKSPACE",
    items: [
      { name: "Overview", icon: LayoutDashboard },
      { name: "Server Management", icon: Server },
      { name: "Commands", icon: Command },
    ],
  },
  {
    label: "PROTECTION & SUPPORT",
    items: [
      { name: "Moderation", icon: ShieldCheck },
      { name: "AutoMod", icon: ShieldAlert },
      { name: "Tickets", icon: Ticket },
    ],
  },
  {
    label: "AUTOMATION",
    items: [
      { name: "Welcome & Goodbye", icon: MessageSquare },
      { name: "Roles & Automation", icon: Users },
      { name: "Custom Commands", icon: Command },
      { name: "Webhooks", icon: Webhook },
    ],
  },
  {
    label: "OPERATIONS",
    items: [
      { name: "Staff Chat", icon: MessageSquareText },
      { name: "Staff Management", icon: UserCog },
      { name: "Announcements", icon: Megaphone },
      { name: "Analytics", icon: BarChart3 },
      { name: "Backups", icon: Archive },
      { name: "Settings", icon: Settings },
    ],
  },
];

const allPages = navigation.flatMap((group) => group.items.map((item) => item.name));

const pageDescriptions: Record<string, string> = {
  Overview: "Server status, integration readiness, and quick actions.",
  "Server Management": "Guild metadata, channels, roles, permissions, audit logs, and health.",
  Commands: "Bot-registered commands and live usage history.",
  Moderation: "Case history, warnings, filters, and guarded bot-confirmed actions.",
  AutoMod: "Automatic community protection rules and exemptions.",
  Tickets: "Multi-panel ticket intake workflows, templates, and transcripts.",
  "Welcome & Goodbye": "Join and leave messages with variables and live preview.",
  "Roles & Automation": "Join roles, boost roles, and delegated role managers.",
  "Custom Commands": "Trigger-based server commands with role rules and previews.",
  Webhooks: "Protected event webhooks with masked URLs and delivery logs.",
  "Staff Chat": "Real-time team channels with server-verified role badges, pins, replies, and triage tags.",
  "Staff Management": "Website dashboard access separated from Discord permissions.",
  Announcements: "Draft, schedule, and send announcements with live preview.",
  Analytics: "Verified member, command, ticket, and moderation activity.",
  Backups: "Export portable JSON backups and manage server-side snapshots.",
  Settings: "General preferences, features, notifications, logging, limits, and sync status.",
};

type DashboardShellProps = {
  serverId: string;
  serverName: string;
  isGlobalOwner: boolean;
  canAccessStaffChat: boolean;
  user: DiscordUser;
};

type LiveStatus = {
  online: boolean;
  guildCount: number;
  totalMembers: number;
  activeTickets: number;
  commandsUsed: number;
  lastHeartbeatAt: string | null;
};

type ReadinessFlags = {
  mockMode: boolean;
  databaseConfigured: boolean;
  discordBotTokenConfigured: boolean;
  botApiConfigured: boolean;
  hostingConfigured: boolean;
};

export default function DashboardShell({
  serverId,
  serverName,
  isGlobalOwner,
  user,
}: DashboardShellProps) {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [serverMenuOpen, setServerMenuOpen] = useState(false);
  const [activePage, setActivePage] = useState("Overview");
  const [search, setSearch] = useState("");
  const [liveStatus, setLiveStatus] = useState<LiveStatus | null>(null);
  const [readiness, setReadiness] = useState<ReadinessFlags | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const [statusRes, readyRes] = await Promise.all([
          fetch(`/api/dashboard/${serverId}/status`, { cache: "no-store" }),
          fetch("/api/v1/integrations/status", { cache: "no-store" }),
        ]);
        if (readyRes.ok && active) {
          setReadiness(await readyRes.json());
        }
        if (statusRes.ok && active) {
          const data = await statusRes.json();
          setLiveStatus({
            online: Boolean(data.bot?.online),
            guildCount: Number(data.bot?.guildCount ?? 0),
            totalMembers: Number(data.bot?.totalMembers ?? 0),
            activeTickets: Number(data.tickets?.active ?? 0),
            commandsUsed: Number(data.commandsUsed ?? 0),
            lastHeartbeatAt: data.bot?.lastHeartbeatAt ?? null,
          });
        } else if (active) {
          setLiveStatus(null);
        }
      } catch {
        if (active) setLiveStatus(null);
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 20_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [serverId]);

  const matchingPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return allPages.filter((name) => name.toLowerCase().includes(q));
  }, [search]);

  const changePage = (page: string) => {
    setActivePage(page);
    setMobileOpen(false);
    setSearch("");
  };

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
  }

  return (
    <div className="dashboard-root" data-server-id={serverId}>
      {mobileOpen && (
        <button
          className="mobile-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`dashboard-sidebar ${collapsed ? "sidebar-collapsed" : ""} ${
          mobileOpen ? "sidebar-mobile-open" : ""
        }`}
      >
        <div className="sidebar-brand">
          <Link href="/" className="flex items-center gap-3 text-inherit no-underline">
            <div className="brand-symbol">
              <Bot size={21} />
            </div>
            {!collapsed && (
              <div className="brand-copy">
                <span className="brand-name">chryna</span>
                <span className="brand-caption">DISCORD MANAGEMENT</span>
              </div>
            )}
          </Link>

          <button
            className="sidebar-close mobile-only"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={19} />
          </button>
        </div>

        <div className="sidebar-server-area">
          {!collapsed && <span className="sidebar-label">CURRENT SERVER</span>}

          <button
            className="server-selector"
            onClick={() => setServerMenuOpen(!serverMenuOpen)}
            aria-expanded={serverMenuOpen}
          >
            <div className="server-avatar">
              <Server size={17} />
            </div>
            {!collapsed && (
              <>
                <span className="server-selector-name">{serverName}</span>
                <ChevronDown size={15} className="muted-icon" />
              </>
            )}
          </button>

          {serverMenuOpen && !collapsed && (
            <div className="server-dropdown">
              <div className="dropdown-heading">SERVER SWITCHER</div>
              <p>
                Managing <strong>{serverName}</strong>
                <br />
                <span className="font-mono text-[10px] tabular-nums">{serverId}</span>
              </p>
              <button onClick={() => router.push("/servers")}>Change server</button>
            </div>
          )}
        </div>

        <nav className="sidebar-navigation" aria-label="Dashboard sections">
          {navigation.map((group) => (
            <div className="nav-group" key={group.label}>
              {!collapsed && <span className="sidebar-label">{group.label}</span>}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.name;
                return (
                  <button
                    key={item.name}
                    title={collapsed ? item.name : undefined}
                    className={`nav-item ${active ? "nav-item-active" : ""}`}
                    onClick={() => changePage(item.name)}
                  >
                    <Icon size={17} strokeWidth={1.8} />
                    {!collapsed && <span>{item.name}</span>}
                  </button>
                );
              })}
            </div>
          ))}

          {isGlobalOwner && (
            <div className="nav-group">
              {!collapsed && <span className="sidebar-label">PLATFORM</span>}
              <Link
                href="/owner"
                title={collapsed ? "Owner Panel" : undefined}
                className="nav-item no-underline"
              >
                <ShieldCheck size={17} strokeWidth={1.8} />
                {!collapsed && <span>Owner Panel</span>}
              </Link>
            </div>
          )}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-divider" />
          <div className="sidebar-user">
            {user.avatar ? (
              <Image
                className="user-avatar"
                src={`https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`}
                alt=""
                width={38}
                height={38}
                unoptimized
              />
            ) : (
              <div className="user-avatar">{user.username[0]?.toUpperCase() || "?"}</div>
            )}
            {!collapsed && (
              <div className="user-copy">
                <span className="user-name">{user.global_name || user.username}</span>
                <span className="user-role font-mono text-[10px] tabular-nums">{user.id}</span>
              </div>
            )}
            {!collapsed && (
              <button
                type="button"
                onClick={signOut}
                title="Sign out"
                aria-label="Sign out"
                className="ml-auto rounded-md p-1.5 text-[var(--muted)] hover:text-[var(--foreground)]"
              >
                <LogOut size={15} />
              </button>
            )}
          </div>
        </div>

        <button
          className="collapse-button desktop-only"
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-only"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <div className="breadcrumb">
              <span>{serverName}</span>
              <ChevronRight size={14} />
              <strong>{activePage}</strong>
            </div>
          </div>

          <div className="topbar-actions relative">
            <label className="search-box">
              <Search size={15} />
              <input
                aria-label="Jump to dashboard section"
                placeholder="Jump to section..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>

            {matchingPages.length > 0 && (
              <div className="absolute top-12 right-12 z-40 w-60 rounded-xl border border-[var(--border)] bg-[var(--glass-surface-strong)] p-1.5 shadow-lg">
                {matchingPages.map((page) => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => changePage(page)}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--foreground)] hover:bg-[var(--glass-subtle-bg)]"
                  >
                    <span>{page}</span>
                    <ChevronRight size={13} className="text-[var(--muted)]" />
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="icon-button"
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            {user.avatar ? (
              <Image
                className="topbar-avatar"
                src={`https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`}
                alt=""
                width={34}
                height={34}
                unoptimized
              />
            ) : (
              <div className="topbar-avatar">{user.username[0]?.toUpperCase() || "?"}</div>
            )}
          </div>
        </header>

        <div className="dashboard-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">CHRYNA DASHBOARD</div>
              <h1>{activePage}</h1>
              <p>{pageDescriptions[activePage] ?? "Manage your Chryna settings."}</p>
            </div>
            <div className="heading-status">
              {liveStatus?.online
                ? "Bot connected · Live"
                : readiness?.mockMode
                  ? "Placeholder mode · Offline"
                  : "Bot offline · Checking"}
            </div>
          </div>

          {activePage === "Overview" ? (
            <div className="space-y-6">
              <section className="welcome-banner">
                <div className="banner-content">
                  <span className="banner-kicker">{serverName}</span>
                  <h2>Server workspace ready.</h2>
                  <p>
                    Server ID <code className="font-mono text-xs">{serverId}</code> · Choose any
                    of the 16 modules in the sidebar. Metrics remain honest and never fabricate
                    disconnected data.
                  </p>
                </div>
              </section>

              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <article className="metric-card">
                  <div className="metric-top">
                    <span>DISCORD BOT</span>
                    <div className="metric-icon"><Bot size={17} /></div>
                  </div>
                  <strong>{liveStatus?.online ? "Online" : "Offline"}</strong>
                  <p>{liveStatus?.lastHeartbeatAt ? "Heartbeat active" : "No live heartbeat"}</p>
                </article>
                <article className="metric-card">
                  <div className="metric-top">
                    <span>BOT HOST (WISPBYTE)</span>
                    <div className="metric-icon"><Server size={17} /></div>
                  </div>
                  <strong>{readiness?.hostingConfigured ? "API linked" : "Manual panel"}</strong>
                  <p>Site on Cloudflare · Bot on Wispbyte</p>
                </article>
                <article className="metric-card">
                  <div className="metric-top">
                    <span>DATABASE SYNC</span>
                    <div className="metric-icon"><Activity size={17} /></div>
                  </div>
                  <strong>{readiness?.databaseConfigured ? "Connected" : "Mock mode"}</strong>
                  <p>{readiness?.botApiConfigured ? "Bot API linked" : "Bot API not configured"}</p>
                </article>
                <article className="metric-card">
                  <div className="metric-top">
                    <span>ACTIVE TICKETS</span>
                    <div className="metric-icon"><Ticket size={17} /></div>
                  </div>
                  <strong className="font-mono tabular-nums">
                    {liveStatus && readiness?.databaseConfigured
                      ? liveStatus.activeTickets.toLocaleString()
                      : "—"}
                  </strong>
                  <p>
                    {readiness?.databaseConfigured
                      ? "Open in this server"
                      : "Waiting for PostgreSQL"}
                  </p>
                </article>
              </section>

              <div className="bottom-grid">
                <section className="panel activity-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Live counters</h3>
                      <p>Only shown when connected to PostgreSQL and Discord.</p>
                    </div>
                    <BarChart3 size={18} />
                  </div>
                  <div className="grid gap-3 pt-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] p-4">
                      <div className="text-xs text-[var(--muted)]">Total members</div>
                      <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--foreground)]">
                        {liveStatus ? liveStatus.totalMembers.toLocaleString() : "—"}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] p-4">
                      <div className="text-xs text-[var(--muted)]">Commands used (30d)</div>
                      <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--foreground)]">
                        {liveStatus && readiness?.databaseConfigured
                          ? liveStatus.commandsUsed.toLocaleString()
                          : "—"}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="panel quick-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Quick actions</h3>
                      <p>Jump directly into common modules.</p>
                    </div>
                    <Gauge size={18} />
                  </div>
                  <div className="quick-links">
                    {[
                      { name: "Staff Chat", icon: MessageSquareText, page: "Staff Chat" },
                      { name: "Manage tickets", icon: Ticket, page: "Tickets" },
                      { name: "Welcome messages", icon: MessageSquare, page: "Welcome & Goodbye" },
                      { name: "Moderation", icon: ShieldCheck, page: "Moderation" },
                      { name: "Webhooks", icon: Webhook, page: "Webhooks" },
                      { name: "Settings & sync", icon: Settings, page: "Settings" },
                    ].map((item) => {
                      const Icon = item.icon;
                      return (
                        <button key={item.name} onClick={() => changePage(item.page)}>
                          <span className="quick-icon"><Icon size={16} /></span>
                          {item.name}
                          <ChevronRight size={14} />
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>
          ) : activePage === "Server Management" ? (
            <ServerManagementPage guildId={serverId} serverName={serverName} />
          ) : activePage === "Commands" ? (
            <CommandsPage guildId={serverId} />
          ) : activePage === "Moderation" ? (
            <ModerationPage guildId={serverId} />
          ) : activePage === "AutoMod" ? (
            <AutoModPage guildId={serverId} />
          ) : activePage === "Tickets" ? (
            <TicketsPage guildId={serverId} />
          ) : activePage === "Welcome & Goodbye" ? (
            <WelcomePage guildId={serverId} />
          ) : activePage === "Roles & Automation" ? (
            <RolesPage guildId={serverId} />
          ) : activePage === "Custom Commands" ? (
            <CustomCommandsPage guildId={serverId} />
          ) : activePage === "Webhooks" ? (
            <WebhooksPage guildId={serverId} />
          ) : activePage === "Staff Chat" ? (
            <StaffChatPage guildId={serverId} />
          ) : activePage === "Staff Management" ? (
            <StaffPage guildId={serverId} />
          ) : activePage === "Announcements" ? (
            <AnnouncementsPage guildId={serverId} />
          ) : activePage === "Analytics" ? (
            <AnalyticsPage guildId={serverId} />
          ) : activePage === "Backups" ? (
            <BackupPage guildId={serverId} />
          ) : (
            <SettingsPage guildId={serverId} />
          )}

          <footer className="dashboard-footer">
            <span>CHRYNA © 2026</span>
            <span>Per-guild verified access</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
