import type { DiscordUser } from "@/lib/discord-auth";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { getDiscordBotToken, getEnvOwnerIds } from "@/lib/integration-config";

type DiscordGuild = {
  id: string;
  name: string;
  icon: string | null;
  owner: boolean;
  permissions: string;
};

type BotGuild = {
  id: string;
  name: string;
  icon: string | null;
};

export type DashboardGuildAccess = {
  guildId: string;
  guildName: string;
  guildIcon: string | null;
  isGlobalOwner: boolean;
  isGuildOwner: boolean;
  isAdministrator: boolean;
  canManageGuild: boolean;
  canManageBot: boolean;
  canManageHosting: boolean;
  canAccessStaffChat: boolean;
  canManageAnnouncements: boolean;
  isDashboardAdministrator: boolean;
  websiteRoleLabel: string | null;
  websiteRoleTier: "owner" | "admin" | "manager" | "staff" | "viewer" | null;
};

export type DashboardGuildAccessResult =
  | { status: "ok"; access: DashboardGuildAccess }
  | { status: "forbidden" }
  | { status: "not-installed" };

const ADMINISTRATOR = 1n << 3n;
const MANAGE_GUILD = 1n << 5n;

export class GuildAccessError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "GuildAccessError";
    this.status = status;
  }
}

// Short per-isolate TTL caches prevent Discord 429 rate limits during rapid dashboard actions.
const userGuildsCache = new Map<string, { expiresAt: number; guilds: DiscordGuild[] }>();
const botGuildCache = new Map<string, { expiresAt: number; guild: BotGuild | null; status: "ok" | "not-installed" }>();
const CACHE_TTL_MS = 45_000;

async function fetchUserGuilds(userId: string, accessToken: string): Promise<DiscordGuild[]> {
  const now = Date.now();
  const cached = userGuildsCache.get(userId);
  if (cached && cached.expiresAt > now) {
    return cached.guilds;
  }

  const response = await fetch("https://discord.com/api/v10/users/@me/guilds", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (response.status === 401) {
    throw new GuildAccessError("Your Discord session expired. Please sign out and sign in again.", 401);
  }
  if (response.status === 429) {
    if (cached) return cached.guilds;
    throw new GuildAccessError("Discord is temporarily rate-limiting guild checks. Wait a few seconds and retry.", 429);
  }
  if (!response.ok) {
    if (cached) return cached.guilds;
    throw new GuildAccessError(`Could not verify your Discord server permissions (HTTP ${response.status}).`, 502);
  }

  const guilds = (await response.json()) as DiscordGuild[];
  userGuildsCache.set(userId, { expiresAt: now + CACHE_TTL_MS, guilds });
  if (userGuildsCache.size > 500) {
    for (const [k, v] of userGuildsCache) {
      if (v.expiresAt <= now) userGuildsCache.delete(k);
    }
  }
  return guilds;
}

async function fetchBotGuild(guildId: string, botToken: string): Promise<{ status: "ok"; guild: BotGuild } | { status: "not-installed" }> {
  const now = Date.now();
  const cached = botGuildCache.get(guildId);
  if (cached && cached.expiresAt > now) {
    return cached.status === "ok" && cached.guild
      ? { status: "ok", guild: cached.guild }
      : { status: "not-installed" };
  }

  const response = await fetch(`https://discord.com/api/v10/guilds/${guildId}`, {
    headers: { Authorization: `Bot ${botToken}` },
    cache: "no-store",
  });

  if (response.status === 403 || response.status === 404) {
    botGuildCache.set(guildId, { expiresAt: now + CACHE_TTL_MS, guild: null, status: "not-installed" });
    return { status: "not-installed" };
  }
  if (response.status === 401) {
    throw new GuildAccessError("DISCORD_BOT_TOKEN is invalid or revoked on the dashboard.", 503);
  }
  if (response.status === 429) {
    if (cached && cached.status === "ok" && cached.guild) {
      return { status: "ok", guild: cached.guild };
    }
    throw new GuildAccessError("Discord is temporarily rate-limiting bot checks. Wait a few seconds and retry.", 429);
  }
  if (!response.ok) {
    if (cached && cached.status === "ok" && cached.guild) {
      return { status: "ok", guild: cached.guild };
    }
    throw new GuildAccessError(`Could not verify Chryna's installation in this server (HTTP ${response.status}).`, 502);
  }

  const guild = (await response.json()) as BotGuild;
  botGuildCache.set(guildId, { expiresAt: now + CACHE_TTL_MS, guild, status: "ok" });
  return { status: "ok", guild };
}

async function loadOptionalWebsiteRoles(userId: string) {
  const defaults = {
    isDbAdmin: false,
    hasBotAccess: false,
    hasHostingAccess: false,
    canStaffChat: false,
    canAnnouncements: false,
    roleLabel: null as string | null,
    roleTier: null as DashboardGuildAccess["websiteRoleTier"],
  };
  if (isDatabaseMocked()) return defaults;

  const db = getDb();
  const safeQuery = async <T,>(sql: string, params: unknown[]): Promise<T[]> => {
    try {
      const res = await db.query(sql, params);
      return res.rows as T[];
    } catch {
      // Missing optional table (e.g., before running migration 007/010) must not crash guild access verification.
      return [];
    }
  };

  const [admins, bots, hosting, perms] = await Promise.all([
    safeQuery("SELECT 1 FROM dashboard_administrators WHERE user_id=$1 LIMIT 1", [userId]),
    safeQuery("SELECT 1 FROM bot_management_access WHERE user_id=$1 LIMIT 1", [userId]),
    safeQuery("SELECT 1 FROM hosting_access WHERE user_id=$1 LIMIT 1", [userId]),
    safeQuery<{
      role_label: string;
      role_tier: DashboardGuildAccess["websiteRoleTier"];
      can_staff_chat: boolean;
      can_announcements: boolean;
      can_manage_bot: boolean;
      can_manage_hosting: boolean;
    }>(
      `SELECT role_label, role_tier, can_staff_chat, can_announcements, can_manage_bot, can_manage_hosting
       FROM website_staff_permissions WHERE user_id=$1 LIMIT 1`,
      [userId],
    ),
  ]);

  const p = perms[0];
  return {
    isDbAdmin: admins.length > 0,
    hasBotAccess: bots.length > 0 || Boolean(p?.can_manage_bot),
    hasHostingAccess: hosting.length > 0 || Boolean(p?.can_manage_hosting),
    canStaffChat: Boolean(p?.can_staff_chat),
    canAnnouncements: Boolean(p?.can_announcements),
    roleLabel: p?.role_label ?? null,
    roleTier: p?.role_tier ?? null,
  };
}

export async function resolveDashboardGuildAccess(
  user: DiscordUser,
  accessToken: string,
  guildId: string,
): Promise<DashboardGuildAccessResult> {
  const isGlobalOwner = getEnvOwnerIds().has(user.id);

  const [userGuilds, dbRoles] = await Promise.all([
    fetchUserGuilds(user.id, accessToken),
    loadOptionalWebsiteRoles(user.id),
  ]);

  const userGuild = userGuilds.find((guild) => guild.id === guildId);
  const isDashboardAdministrator = isGlobalOwner || dbRoles.isDbAdmin;
  const hasBotManagementAccess = isGlobalOwner || dbRoles.hasBotAccess;
  const hasHostingAccess = isGlobalOwner || dbRoles.hasHostingAccess;

  if (!userGuild && !isDashboardAdministrator && !dbRoles.canStaffChat) {
    return { status: "forbidden" };
  }

  const permissions = userGuild ? BigInt(userGuild.permissions) : 0n;
  const isGuildOwner = userGuild?.owner === true;
  const isAdministrator = (permissions & ADMINISTRATOR) !== 0n;
  const hasManageGuild = (permissions & MANAGE_GUILD) !== 0n;

  if (
    !isDashboardAdministrator &&
    !hasBotManagementAccess &&
    !dbRoles.canStaffChat &&
    !isGuildOwner &&
    !isAdministrator &&
    !hasManageGuild
  ) {
    return { status: "forbidden" };
  }

  const botToken = getDiscordBotToken();
  if (!botToken) {
    throw new GuildAccessError(
      "DISCORD_BOT_TOKEN is not configured on the dashboard. Add it in Cloudflare Workers → Variables and Secrets.",
      503,
    );
  }

  const botCheck = await fetchBotGuild(guildId, botToken);
  if (botCheck.status === "not-installed") {
    return { status: "not-installed" };
  }

  return {
    status: "ok",
    access: {
      guildId,
      guildName: userGuild?.name ?? botCheck.guild.name,
      guildIcon: userGuild?.icon ?? botCheck.guild.icon,
      isGlobalOwner,
      isGuildOwner,
      isAdministrator,
      isDashboardAdministrator,
      canManageGuild: isDashboardAdministrator || isGuildOwner || isAdministrator || hasManageGuild,
      canManageBot: isGlobalOwner || isAdministrator || hasBotManagementAccess,
      canManageHosting: hasHostingAccess,
      canAccessStaffChat: isGlobalOwner || isDashboardAdministrator || hasBotManagementAccess || dbRoles.canStaffChat,
      canManageAnnouncements: isGlobalOwner || dbRoles.canAnnouncements,
      websiteRoleLabel: dbRoles.roleLabel,
      websiteRoleTier: dbRoles.roleTier,
    },
  };
}
