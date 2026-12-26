"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  RefreshCw,
  ArrowUpRight,
  Server,
  LogOut,
  ShieldAlert,
  Lock,
} from "lucide-react";
import SiteHeader from "@/components/marketing/site-header";
import SiteFooter from "@/components/marketing/site-footer";

type Guild = {
  id: string;
  name: string;
  icon: string | null;
  owner: boolean;
  permissions: string;
  installed: boolean;
};

type User = {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
};

function hasManagePermission(guild: Guild) {
  try {
    const permissions = BigInt(guild.permissions);
    const ADMINISTRATOR = 1n << 3n;
    const MANAGE_GUILD = 1n << 5n;
    return (
      guild.owner ||
      (permissions & ADMINISTRATOR) !== 0n ||
      (permissions & MANAGE_GUILD) !== 0n
    );
  } catch {
    return guild.owner;
  }
}

function getPermissionLabel(guild: Guild) {
  if (guild.owner) return "Server owner";
  try {
    const permissions = BigInt(guild.permissions);
    if ((permissions & (1n << 3n)) !== 0n) return "Administrator";
    if ((permissions & (1n << 5n)) !== 0n) return "Manage Server";
  } catch {
    // Ignore parse issue
  }
  return "Member";
}

function guildIcon(guild: Guild) {
  return guild.icon
    ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`
    : null;
}

export default function ServersPage() {
  const router = useRouter();
  const [guilds, setGuilds] = useState<Guild[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [oauthUnconfigured, setOauthUnconfigured] = useState(false);
  const [botTokenMissing, setBotTokenMissing] = useState(false);
  const [error, setError] = useState("");

  const loadData = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const statusRes = await fetch("/api/v1/integrations/status", { cache: "no-store" });
      if (statusRes.ok) {
        const status = await statusRes.json();
        setBotTokenMissing(!status.discordBotTokenConfigured);
        setOauthUnconfigured(!status.discordOAuthConfigured);
      }

      const [meResponse, guildResponse] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/discord/guilds", { cache: "no-store" }),
      ]);

      if (meResponse.status === 401 || guildResponse.status === 401) {
        if (statusRes.ok) {
          const status = await statusRes.json().catch(() => null);
          if (status && !status.discordOAuthConfigured) {
            setUser(null);
            setGuilds([]);
            setOauthUnconfigured(true);
            setError(
              "Discord sign-in is disabled until DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DISCORD_REDIRECT_URI, and SESSION_SECRET are configured. No production Discord or database connections are active."
            );
            setLoading(false);
            return;
          }
        }
        router.push("/api/auth/refresh?returnTo=%2Fservers");
        return;
      }

      if (!meResponse.ok || !guildResponse.ok) {
        const data = await guildResponse.json().catch(() => ({}));
        throw new Error(data.error || "Unable to load your servers.");
      }

      const meData = await meResponse.json();
      const guildData = await guildResponse.json();

      setError("");
      setUser(meData.user);
      setGuilds(Array.isArray(guildData.guilds) ? guildData.guilds : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData(false));
  }, [loadData]);

  const filteredGuilds = useMemo(() => {
    const query = search.trim().toLowerCase();
    return guilds
      .filter(
        (guild) =>
          guild.name.toLowerCase().includes(query) ||
          guild.id.includes(query)
      )
      .sort((a, b) => {
        if (a.installed !== b.installed) return Number(b.installed) - Number(a.installed);
        const aCanManage = hasManagePermission(a);
        const bCanManage = hasManagePermission(b);
        if (aCanManage !== bCanManage) return Number(bCanManage) - Number(aCanManage);
        return a.name.localeCompare(b.name);
      });
  }, [guilds, search]);

  function addBot(guildId: string) {
    const clientId = process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID;
    if (!clientId) {
      setError("NEXT_PUBLIC_DISCORD_CLIENT_ID is not configured yet.");
      return;
    }
    const params = new URLSearchParams({
      client_id: clientId,
      scope: "bot applications.commands",
      permissions: "0",
      guild_id: guildId,
      disable_guild_select: "true",
    });
    window.location.assign(`https://discord.com/oauth2/authorize?${params.toString()}`);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-12 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="m-0 text-xs font-semibold tracking-[0.14em] text-indigo-600 uppercase dark:text-indigo-400">
              Your Workspace
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-[-0.025em]">Select a server</h1>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Choose a Discord server to configure with Chryna. Access is verified per guild on the server.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {user && (
              <div className="hidden items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--glass-panel-bg)] px-3 py-2 text-xs sm:flex">
                {user.avatar ? (
                  <Image
                    src={`https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`}
                    alt=""
                    width={24}
                    height={24}
                    className="h-6 w-6 rounded-full object-cover"
                    unoptimized
                  />
                ) : (
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-indigo-500/15 font-semibold text-indigo-600 dark:text-indigo-300">
                    {user.username[0]?.toUpperCase() || "?"}
                  </span>
                )}
                <div className="leading-tight">
                  <div className="font-semibold text-[var(--foreground)]">
                    {user.global_name || user.username}
                  </div>
                  <div className="font-mono text-[10px] text-[var(--muted)] tabular-nums">
                    {user.id}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={logout}
                  title="Sign out"
                  aria-label="Sign out"
                  className="ml-1 rounded-md p-1 text-[var(--muted)] hover:text-[var(--foreground)]"
                >
                  <LogOut size={14} />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--glass-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--foreground)] transition-colors hover:border-indigo-500/40 disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
          <label className="flex w-full max-w-sm items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--glass-input-bg)] px-3.5 py-2.5 text-sm">
            <Search size={16} className="shrink-0 text-[var(--muted)]" />
            <input
              placeholder="Search by server name or ID..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full bg-transparent text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]"
            />
          </label>
          <span className="font-mono text-xs text-[var(--muted)] tabular-nums">
            {filteredGuilds.length} server{filteredGuilds.length === 1 ? "" : "s"}
          </span>
        </div>

        {error && (
          <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4 text-sm text-[var(--foreground)]">
            <ShieldAlert size={18} className="mt-0.5 shrink-0 text-amber-500" />
            <div>
              <p className="m-0 leading-relaxed">{error}</p>
              {oauthUnconfigured && (
                <div className="mt-3 flex flex-wrap gap-3">
                  <Link
                    href="/docs#discord-oauth"
                    className="text-xs font-semibold text-indigo-600 no-underline hover:underline dark:text-indigo-300"
                  >
                    Read OAuth setup guide
                  </Link>
                  <Link
                    href="/support"
                    className="text-xs font-semibold text-[var(--muted)] no-underline hover:text-[var(--foreground)]"
                  >
                    View integration readiness
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}

        {loading ? (
          <div className="mt-10 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-12 text-center">
            <RefreshCw className="mx-auto animate-spin text-[var(--muted)]" size={22} />
            <p className="mt-3 text-sm font-medium text-[var(--foreground)]">Loading your servers</p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Checking your Discord session and Chryna installations.
            </p>
          </div>
        ) : oauthUnconfigured && guilds.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-10 text-center">
            <Lock size={26} className="mx-auto text-[var(--muted)]" />
            <h2 className="mt-4 text-base font-semibold text-[var(--foreground)]">
              Authentication remains enforced
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--muted)]">
              Server selection never bypasses Discord OAuth2. Once credentials are configured,
              your guilds, installation status, and permission levels will appear here.
            </p>
          </div>
        ) : filteredGuilds.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-12 text-center">
            <Server size={26} className="mx-auto text-[var(--muted)]" />
            <p className="mt-3 text-sm font-semibold text-[var(--foreground)]">No servers found</p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Try another search term or confirm your Discord account belongs to a managed server.
            </p>
          </div>
        ) : (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredGuilds.map((guild) => {
              const canManage = hasManagePermission(guild);
              const icon = guildIcon(guild);
              const stateLabel = botTokenMissing
                ? "Integration unavailable"
                : guild.installed
                  ? "Bot installed"
                  : !canManage
                    ? "Missing permissions"
                    : "Not installed";

              const stateColor = botTokenMissing
                ? "text-amber-600 dark:text-amber-400"
                : guild.installed
                  ? "text-emerald-600 dark:text-emerald-400"
                  : !canManage
                    ? "text-[var(--muted)]"
                    : "text-amber-600 dark:text-amber-400";

              return (
                <article
                  key={guild.id}
                  className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5 backdrop-blur-xl transition-colors hover:border-indigo-500/35"
                >
                  <div className="flex items-start gap-3.5">
                    {icon ? (
                      <Image
                        className="h-12 w-12 shrink-0 rounded-xl object-cover"
                        src={icon}
                        alt=""
                        width={96}
                        height={96}
                        unoptimized
                      />
                    ) : (
                      <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
                        <Server size={20} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
                        {guild.name}
                      </h2>
                      <p className="mt-0.5 text-xs text-[var(--muted)]">
                        {getPermissionLabel(guild)}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-[var(--muted)] tabular-nums">
                        {guild.id}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[var(--border)] pt-3.5">
                    <span className={`text-xs font-medium ${stateColor}`}>{stateLabel}</span>

                    {guild.installed && canManage ? (
                      <button
                        type="button"
                        onClick={() => router.push(`/dashboard?server=${guild.id}`)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                      >
                        Manage <ArrowUpRight size={13} />
                      </button>
                    ) : !guild.installed && canManage ? (
                      <button
                        type="button"
                        onClick={() => addBot(guild.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--glass-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:border-indigo-500/40"
                      >
                        Add Bot <ArrowUpRight size={13} />
                      </button>
                    ) : (
                      <span className="text-xs text-[var(--muted)]">No access</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
