
"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import type { DiscordUser } from "@/lib/discord-auth";
import TicketsPage from "@/components/dashboard/tickets-page";
import WelcomePage from "@/components/dashboard/welcome-page";
import AuditLogsPage from "@/components/dashboard/audit-logs-page";
import FeaturesPage from "@/components/dashboard/features-page";
import ModerationPage from "@/components/dashboard/moderation-page";
import GeneralSettingsPage from "@/components/dashboard/general-settings-page";
import CommandsPage from "@/components/dashboard/commands-page";
import InviteTrackingPage from "@/components/dashboard/invite-tracking-page";
import AutoModPage from "@/components/dashboard/automod-page";
import HealthPage from "@/components/dashboard/health-page";
import BackupPage from "@/components/dashboard/backup-page";
import RolesPage from "@/components/dashboard/roles-page";
import CustomCommandsPage from "@/components/dashboard/custom-commands-page";
import {
  Activity,
  Archive,
  ArrowDownUp,
  Bell,
  Blocks,
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Command,
  Gauge,
  LayoutDashboard,
  LifeBuoy,
  Menu,
  MessageSquare,
  Search,
  Settings,
  ShieldCheck,
  ShieldAlert,
  ScrollText,
  Server,
  Ticket,
  Users,
  Webhook,
  X,
} from "lucide-react";

const navigation = [
  {
    label: "OVERVIEW",
    items: [{ name: "Home", icon: LayoutDashboard }],
  },
  {
    label: "BOT MANAGEMENT",
    items: [
      { name: "Commands", icon: Command },
      { name: "Features", icon: Blocks },
      { name: "Moderation", icon: ShieldCheck },
      { name: "AutoMod", icon: ShieldAlert },
      { name: "Custom Commands", icon: Command },
      { name: "Roles & Members", icon: Users },
    ],
  },
  {
    label: "SERVER TOOLS",
    items: [
      { name: "Tickets", icon: Ticket },
      { name: "Welcome & Goodbye", icon: MessageSquare },
      { name: "Invite Tracking", icon: Users },
      { name: "Webhooks", icon: Webhook },
      { name: "Audit Logs", icon: ScrollText },
    ],
  },
  {
    label: "SETTINGS",
    items: [{ name: "General Settings", icon: Settings }, { name: "Health Check", icon: Activity }, { name: "Backups", icon: Archive }],
  },
];

const metrics = [
  {
    label: "TOTAL MEMBERS",
    value: "—",
    detail: "Waiting for Discord connection",
    icon: Server,
  },
  {
    label: "COMMANDS USED",
    value: "—",
    detail: "Usage data not connected",
    icon: Command,
  },
  {
    label: "ACTIVE TICKETS",
    value: "—",
    detail: "Ticket data not connected",
    icon: Ticket,
  },
  {
    label: "BOT UPTIME",
    value: "—",
    detail: "Live status not connected",
    icon: Activity,
  },
];

const pageDescriptions: Record<string, string> = {
  Home: "A quick look at what's happening in your server.",
  Commands: "Browse Chryna commands and manage their settings.",
  Features: "Choose which Chryna features are enabled in this server.",
  Moderation: "Review moderation tools and server moderation activity.",
  AutoMod: "Configure automatic protection for your community.",
  "Custom Commands": "Build custom server commands, responses and role actions.",
  "Roles & Members": "Configure join and boost roles and delegate role management safely.",
  Tickets: "Set up ticket panels and manage member support requests.",
  "Invite Tracking": "Track which invite links bring members into your server.",
  "Welcome & Goodbye": "Manage the messages members see when they join or leave.",
  Webhooks: "Create and manage webhook messages.",
  "Audit Logs": "Choose which server events Chryna records.",
  "Help & Support": "Get help with Chryna or contact the support team.",
  "General Settings": "Manage basic settings for this server.",
  "Health Check": "Check bot connectivity, permissions and database health.",
  Backups: "Export a portable backup of this server's Chryna configuration.",
  "Staff Chat": "A private workspace for authorized Chryna staff.",
  "Owner Panel": "Manage Chryna's global settings and access.",
};

type DashboardShellProps = {
  serverId: string;
  serverName: string;
  isGlobalOwner: boolean;
  canAccessStaffChat: boolean;
  user: DiscordUser;
};

export default function DashboardShell({
  serverId,
  serverName,
  isGlobalOwner,
  canAccessStaffChat,
  user,
}: DashboardShellProps) {
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const selectedServer = serverName;
  const [serverMenuOpen, setServerMenuOpen] = useState(false);
  const [activePage, setActivePage] = useState("Home");
  const [search, setSearch] = useState("");
  const [liveStatus, setLiveStatus] = useState<{ online: boolean; guildCount: number; totalMembers: number; activeTickets: number; commandsUsed: number; lastHeartbeatAt: string | null } | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch(`/api/dashboard/${serverId}/status`, { cache: "no-store" });
        if (!response.ok) throw new Error("Status unavailable");
        const data = await response.json();
        if (active) setLiveStatus({
          online: Boolean(data.bot?.online),
          guildCount: Number(data.bot?.guildCount ?? 0),
          totalMembers: Number(data.bot?.totalMembers ?? 0),
          activeTickets: Number(data.tickets?.active ?? 0),
          commandsUsed: Number(data.commandsUsed ?? 0),
          lastHeartbeatAt: data.bot?.lastHeartbeatAt ?? null,
        });
      } catch {
        if (active) setLiveStatus(null);
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 20_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [serverId]);

  // These must be replaced by verified server-side session permissions.
  // Do not change them to true to grant access.
  const visibleNavigation = navigation.map((group) => ({
    ...group,
    items: [...group.items],
  }));

  if (canAccessStaffChat) {
    visibleNavigation.push({
      label: "WORKSPACE",
      items: [{ name: "Staff Chat", icon: MessageSquare }],
    });
  }

  if (isGlobalOwner) {
    visibleNavigation.push({
      label: "OWNER",
      items: [{ name: "Owner Panel", icon: ShieldCheck }],
    });
  }

  const changePage = (page: string) => {
    setActivePage(page);
    setMobileOpen(false);
  };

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
          <div className="brand-symbol">
            <Bot size={23} />
          </div>

          {!collapsed && (
            <div className="brand-copy">
              <span className="brand-name">chryna</span>
              <span className="brand-caption">DISCORD MANAGEMENT</span>
            </div>
          )}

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
              <Server size={18} />
            </div>

            {!collapsed && (
              <>
                <span className="server-selector-name">{selectedServer}</span>
                <ChevronDown size={15} className="muted-icon" />
              </>
            )}
          </button>

          {serverMenuOpen && !collapsed && (
            <div className="server-dropdown">
              <div className="dropdown-heading">YOUR SERVERS</div>
              <p>
                You are managing {selectedServer}. You can switch to another
                server from your workspace list.
              </p>
              <button onClick={() => router.push("/servers")}>Change server</button>
            </div>
          )}
        </div>

        <nav className="sidebar-navigation">
          {visibleNavigation.map((group) => (
            <div className="nav-group" key={group.label}>
              {!collapsed && (
                <span className="sidebar-label">{group.label}</span>
              )}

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
                    <Icon size={18} strokeWidth={1.8} />
                    {!collapsed && <span>{item.name}</span>}
                    {active && <span className="nav-active-indicator" />}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <button
            className={`nav-item ${
              activePage === "Help & Support" ? "nav-item-active" : ""
            }`}
            onClick={() => changePage("Help & Support")}
          >
            <CircleHelp size={18} />
            {!collapsed && <span>Help & Support</span>}
          </button>

          <div className="sidebar-divider" />

          <div className="sidebar-user">
            {user.avatar ? (
              <Image
                className="user-avatar"
                src={`https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`}
                alt=""
                width={40}
                height={40}
                unoptimized
              />
            ) : (
              <div className="user-avatar">{user.username[0]?.toUpperCase() || "?"}</div>
            )}
            {!collapsed && (
              <div className="user-copy">
                <span className="user-name">{user.global_name || user.username}</span>
                <span className="user-role">Discord account</span>
              </div>
            )}
            {!collapsed && <ChevronDown size={15} className="muted-icon" />}
          </div>
        </div>

        <button
          className="collapse-button desktop-only"
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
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
              <span>Chryna</span>
              <ChevronRight size={14} />
              <strong>{activePage}</strong>
            </div>
          </div>

          <div className="topbar-actions">
            <label className="search-box">
              <Search size={16} />
              <input
                aria-label="Search dashboard"
                placeholder="Search..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <kbd>⌘ K</kbd>
            </label>

            <button className="icon-button" aria-label="Notifications">
              <Bell size={18} />
            </button>

            {user.avatar ? (
              <Image
                className="topbar-avatar"
                src={`https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`}
                alt=""
                width={36}
                height={36}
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
              <div className="eyebrow">
                <span className="eyebrow-dot" />
                CHRYNA DASHBOARD
              </div>
              <h1>{activePage}</h1>
              <p>{pageDescriptions[activePage] ?? "Manage your Chryna settings."}</p>
            </div>

            <div className="heading-status">
              <span className="status-indicator" />
              {liveStatus?.online ? "Bot connected · Live" : "Bot offline · Checking connection"}
            </div>
          </div>

          {activePage === "Home" ? (
            <>
              <section className="welcome-banner">
                <div className="banner-content">
                  <span className="banner-kicker">YOUR SERVER WORKSPACE</span>
                  <h2>Welcome to Chryna.</h2>
                  <p>
                    Your Discord server is connected. Choose a tool from the
                    sidebar to manage its settings and activity.
                  </p>
                </div>
              </section>

              <div className="section-heading">
                <div>
                  <h3>Server overview</h3>
                  <p>Live information from your selected Discord server.</p>
                </div>
                <button className="subtle-button" disabled>
                  <ArrowDownUp size={15} />
                  Live data pending
                </button>
              </div>

              <section className="metrics-grid">
                {metrics.map((metric) => {
                  const Icon = metric.icon;
                  const value =
                    metric.label === "TOTAL MEMBERS" ? (liveStatus ? liveStatus.totalMembers.toLocaleString() : "—") :
                    metric.label === "ACTIVE TICKETS" ? (liveStatus ? liveStatus.activeTickets.toLocaleString() : "—") :
                    metric.label === "COMMANDS USED" ? (liveStatus ? liveStatus.commandsUsed.toLocaleString() : "—") :
                    metric.label === "BOT UPTIME" ? (liveStatus?.online ? "Online" : "Offline") : metric.value;
                  const detail =
                    metric.label === "TOTAL MEMBERS" ? (liveStatus ? "Across Chryna-connected servers" : "Waiting for bot heartbeat") :
                    metric.label === "ACTIVE TICKETS" ? (liveStatus ? "Open tickets in this server" : "Waiting for database connection") :
                    metric.label === "COMMANDS USED" ? (liveStatus ? "Commands used in the last 30 days" : "Waiting for database connection") :
                    metric.label === "BOT UPTIME" ? (liveStatus?.online ? "Heartbeat received within 90 seconds" : "No recent heartbeat") : metric.detail;
                  return (
                    <article className="metric-card" key={metric.label}>
                      <div className="metric-top">
                        <span>{metric.label}</span>
                        <div className="metric-icon"><Icon size={18} /></div>
                      </div>
                      <strong>{value}</strong>
                      <p>{detail}</p>
                    </article>
                  );
                })}
              </section>

              <div className="bottom-grid">
                <section className="panel activity-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Recent activity</h3>
                      <p>Recent events from your server.</p>
                    </div>
                    <Activity size={18} />
                  </div>

                  <div className="empty-state">
                    <div className="empty-icon">
                      <Activity size={23} />
                    </div>
                    <strong>No activity to show yet</strong>
                    <span>
                      Activity will appear here after the bot is connected.
                    </span>
                  </div>
                </section>

                <section className="panel quick-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Quick access</h3>
                      <p>Frequently used server tools.</p>
                    </div>
                    <Gauge size={18} />
                  </div>

                  <div className="quick-links">
                    {[
                      { name: "Manage tickets", icon: Ticket, page: "Tickets" },
                      {
                        name: "Welcome messages",
                        icon: MessageSquare,
                        page: "Welcome & Goodbye",
                      },
                      { name: "Moderation", icon: ShieldCheck, page: "Moderation" },
                      { name: "Audit logs", icon: ScrollText, page: "Audit Logs" },
                    ].map((item) => {
                      const Icon = item.icon;

                      return (
                        <button
                          key={item.name}
                          onClick={() => changePage(item.page)}
                        >
                          <span className="quick-icon">
                            <Icon size={17} />
                          </span>
                          {item.name}
                          <ChevronRight size={15} />
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>
            </>
          ) : activePage === "Tickets" ? (
            <TicketsPage guildId={serverId} />
          ) : activePage === "Welcome & Goodbye" ? (
            <WelcomePage guildId={serverId} />
          ) : activePage === "Audit Logs" ? (
            <AuditLogsPage guildId={serverId} />
          ) : activePage === "Features" ? (
            <FeaturesPage guildId={serverId} />
          ) : activePage === "Moderation" ? (
            <ModerationPage guildId={serverId} />
          ) : activePage === "General Settings" ? (
            <GeneralSettingsPage guildId={serverId} />
          ) : activePage === "Commands" ? (
            <CommandsPage guildId={serverId} />
          ) : activePage === "Invite Tracking" ? (
            <InviteTrackingPage guildId={serverId} />
          ) : activePage === "AutoMod" ? (
            <AutoModPage guildId={serverId} />
          ) : activePage === "Custom Commands" ? (
            <CustomCommandsPage guildId={serverId} />
          ) : activePage === "Roles & Members" ? (
            <RolesPage guildId={serverId} />
          ) : activePage === "Health Check" ? (
            <HealthPage guildId={serverId} />
          ) : activePage === "Backups" ? (
            <BackupPage guildId={serverId} />
          ) : (
            <section className="panel placeholder-panel">
              <div className="empty-icon">
                <LifeBuoy size={25} />
              </div>
              <h3>{activePage}</h3>
              <p>
                This section is part of the dashboard structure. Its settings
                and actions will be connected to the Chryna backend as we build
                each feature.
              </p>
              <button
                className="subtle-button"
                onClick={() => changePage("Home")}
              >
                Back to overview
              </button>
            </section>
          )}

          <footer className="dashboard-footer">
            <span>CHRYNA © 2026</span>
            <span>Built for communities.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
