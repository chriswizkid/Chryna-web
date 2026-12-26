import type { DiscordUser } from "@/lib/discord-auth";
import { getDb } from "@/lib/db";
import { getDiscordBotToken } from "@/lib/integration-config";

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
  isDashboardAdministrator: boolean;
};

export type DashboardGuildAccessResult =
  | { status: "ok"; access: DashboardGuildAccess }
  | { status: "forbidden" }
  | { status: "not-installed" };

const ADMINISTRATOR = 1n << 3n;
const MANAGE_GUILD = 1n << 5n;

function getGlobalOwnerIds() {
  return new Set(
    (process.env.CHRYNA_OWNER_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

export async function resolveDashboardGuildAccess(
  user: DiscordUser,
  accessToken: string,
  guildId: string,
): Promise<DashboardGuildAccessResult> {
  const isGlobalOwner = getGlobalOwnerIds().has(user.id);

  const userGuildsResponse = await fetch(
    "https://discord.com/api/v10/users/@me/guilds",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    },
  );

  if (!userGuildsResponse.ok) {
    throw new Error("Could not verify your Discord server permissions.");
  }

  const userGuilds = (await userGuildsResponse.json()) as DiscordGuild[];
  const userGuild = userGuilds.find((guild) => guild.id === guildId);

  const db = getDb();
  const [dashboardAdminResult, botAccessResult, hostingAccessResult] = await Promise.all([
    db.query("SELECT 1 FROM dashboard_administrators WHERE user_id=$1 LIMIT 1", [user.id]),
    db.query("SELECT 1 FROM bot_management_access WHERE user_id=$1 LIMIT 1", [user.id]),
    db.query("SELECT 1 FROM hosting_access WHERE user_id=$1 LIMIT 1", [user.id]),
  ]);
  const isDashboardAdministrator = isGlobalOwner || (dashboardAdminResult.rowCount ?? 0) > 0;
  const hasBotManagementAccess = isGlobalOwner || (botAccessResult.rowCount ?? 0) > 0;
  const hasHostingAccess = isGlobalOwner || (hostingAccessResult.rowCount ?? 0) > 0;

  if (!userGuild && !isDashboardAdministrator) {
    return { status: "forbidden" };
  }

  const permissions = userGuild ? BigInt(userGuild.permissions) : 0n;
  const isGuildOwner = userGuild?.owner === true;
  const isAdministrator = (permissions & ADMINISTRATOR) !== 0n;
  const hasManageGuild = (permissions & MANAGE_GUILD) !== 0n;

  if (!isDashboardAdministrator && !hasBotManagementAccess && !isGuildOwner && !isAdministrator && !hasManageGuild) {
    return { status: "forbidden" };
  }

  const botToken = getDiscordBotToken();
  if (!botToken) {
    throw new Error("The Chryna bot token is not configured on the dashboard.");
  }

  const botGuildResponse = await fetch(
    `https://discord.com/api/v10/guilds/${guildId}`,
    {
      headers: { Authorization: `Bot ${botToken}` },
      cache: "no-store",
    },
  );

  if (botGuildResponse.status === 403 || botGuildResponse.status === 404) {
    return { status: "not-installed" };
  }

  if (!botGuildResponse.ok) {
    throw new Error("Could not verify the Chryna installation. Try again.");
  }

  const botGuild = (await botGuildResponse.json()) as BotGuild;

  return {
    status: "ok",
    access: {
      guildId,
      guildName: userGuild?.name ?? botGuild.name,
      guildIcon: userGuild?.icon ?? botGuild.icon,
      isGlobalOwner,
      isGuildOwner,
      isAdministrator,
      isDashboardAdministrator,
      canManageGuild: isDashboardAdministrator || isGuildOwner || isAdministrator || hasManageGuild,
      canManageBot: isGlobalOwner || isAdministrator || hasBotManagementAccess,
      canManageHosting: hasHostingAccess,
      canAccessStaffChat: isDashboardAdministrator || hasBotManagementAccess,
    },
  };
}
