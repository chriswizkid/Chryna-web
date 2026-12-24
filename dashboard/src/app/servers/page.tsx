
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
  Bot,
  ShieldAlert,
} from "lucide-react";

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
  const permissions = BigInt(guild.permissions);
  const ADMINISTRATOR = 1n << 3n;
  const MANAGE_GUILD = 1n << 5n;

  return (
    guild.owner ||
    (permissions & ADMINISTRATOR) !== 0n ||
    (permissions & MANAGE_GUILD) !== 0n
  );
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
  const [error, setError] = useState("");

  const loadData = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);

    try {
      const [meResponse, guildResponse] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/discord/guilds", { cache: "no-store" }),
      ]);

      if (meResponse.status === 401 || guildResponse.status === 401) {
        router.push("/api/auth/refresh?returnTo=%2Fservers");
        return;
      }

      if (!meResponse.ok || !guildResponse.ok) {
        const data = await guildResponse.json();
        throw new Error(data.error || "Unable to load your servers.");
      }

      const meData = await meResponse.json();
      const guildData = await guildResponse.json();

      setError("");
      setUser(meData.user);
      setGuilds(guildData.guilds);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData(false));
  }, [loadData]);

const filteredGuilds = useMemo(() => {
  return guilds
    .filter((guild) =>
      guild.name.toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) => {
      // Installed servers first
      if (a.installed !== b.installed) {
        return Number(b.installed) - Number(a.installed);
      }

      // Servers the user can manage/add to next
      const aCanManage = hasManagePermission(a);
      const bCanManage = hasManagePermission(b);

      if (aCanManage !== bCanManage) {
        return Number(bCanManage) - Number(aCanManage);
      }

      return a.name.localeCompare(b.name);
    });
}, [guilds, search]);

  function addBot(guildId: string) {
    const clientId = process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID;

    if (!clientId) {
      setError("The public Discord application ID is not configured.");
      return;
    }

    const params = new URLSearchParams({
      client_id: clientId,
      scope: "bot applications.commands",
      permissions: "0",
      guild_id: guildId,
      disable_guild_select: "true",
    });

    window.location.assign(
      `https://discord.com/oauth2/authorize?${params.toString()}`
    );
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
  }

  return (
    <main className="servers-page">
      <header className="servers-header">
        <Link href="/" className="servers-brand">
          <span className="servers-brand-icon">
            <Bot size={23} />
          </span>
          <span>
            <strong>chryna</strong>
            <small>CONTROL CENTER</small>
          </span>
        </Link>

        <div className="servers-account">
          {user?.avatar && user.id ? (
            <Image
              src={`https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`}
              alt=""
              width={64}
              height={64}
              unoptimized
            />
          ) : (
            <span className="servers-account-placeholder">
              {user?.username?.[0]?.toUpperCase() || "?"}
            </span>
          )}

          <span>{user?.global_name || user?.username || "Discord account"}</span>

          <button onClick={logout} title="Sign out">
            <LogOut size={17} />
          </button>
        </div>
      </header>

      <section className="servers-main">
        <div className="servers-heading">
          <div>
            <span className="servers-eyebrow">YOUR WORKSPACE</span>
            <h1>Select a server</h1>
            <p>
              Choose a Discord server to manage with Chryna.
            </p>
          </div>

          <button
            className="servers-refresh"
            onClick={() => void loadData()}
            disabled={loading}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>

        <div className="servers-toolbar">
          <div className="servers-search">
            <Search size={17} />
            <input
              placeholder="Search your servers..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <span>{guilds.length} servers found</span>
        </div>

        {error && (
          <div className="servers-error">
            <ShieldAlert size={18} />
            {error}
          </div>
        )}

        {loading ? (
          <div className="servers-message">
            <RefreshCw className="servers-spinner" size={23} />
            <strong>Loading your servers</strong>
            <p>Checking your Discord account and Chryna installations.</p>
          </div>
        ) : filteredGuilds.length === 0 ? (
          <div className="servers-message">
            <Server size={27} />
            <strong>No servers found</strong>
            <p>Try another search or check your Discord account.</p>
          </div>
        ) : (
          <div className="servers-grid">
            {filteredGuilds.map((guild) => {
              const canManage = hasManagePermission(guild);
              const icon = guildIcon(guild);

              return (
                <article className="server-card" key={guild.id}>
                  <div className="server-card-top">
                    {icon ? (
                      <Image
                        className="server-card-icon"
                        src={icon}
                        alt=""
                        width={128}
                        height={128}
                        unoptimized
                      />
                    ) : (
                      <div className="server-card-icon server-card-fallback">
                        <Server size={24} />
                      </div>
                    )}

                    <div className="server-card-info">
                      <h2>{guild.name}</h2>
                      <span>{guild.owner ? "Server owner" : "Discord server"}</span>
                    </div>
                  </div>

                  <div className="server-card-bottom">
                    <span
                      className={`server-install-status ${
                        guild.installed ? "installed" : "not-installed"
                      }`}
                    >
                      <span />
                      {guild.installed ? "Chryna installed" : "Not installed"}
                    </span>

                    {guild.installed && canManage ? (
                     <button
  className="server-action"
  onClick={() => {
    router.push(`/dashboard?server=${guild.id}`);
  }}
>
  Manage <ArrowUpRight size={15} />
</button>
                    ) : !guild.installed && canManage ? (
                      <button
                        className="server-action"
                        onClick={() => addBot(guild.id)}
                      >
                        Add Bot <ArrowUpRight size={15} />
                      </button>
                    ) : (
                      <span className="server-no-access">
                        No access
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <footer className="servers-footer">
          <span>CHRYNA © 2026</span>
          <span>Built for communities.</span>
        </footer>
      </section>
    </main>
  );
}
