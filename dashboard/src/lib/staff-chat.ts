import "server-only";
import { getDb, isDatabaseMocked } from "@/lib/db";
import type { DashboardGuildAccess } from "@/lib/discord-permissions";

export type StaffRoleTier = "owner" | "admin" | "manager" | "staff" | "viewer";

export type StaffIdentity = {
  roleLabel: string;
  roleTier: StaffRoleTier;
  canModerateChat: boolean;
  canManageChannels: boolean;
  canPinMessages: boolean;
};

export const DEFAULT_STAFF_CHANNELS = [
  {
    slug: "general-staff",
    name: "general-staff",
    topic: "Daily coordination, handoffs, and quick server updates for staff.",
    category: "general",
    sortOrder: 10,
  },
  {
    slug: "incidents",
    name: "incidents",
    topic: "Urgent raids, scams, outages, and active moderation escalations.",
    category: "incidents",
    sortOrder: 20,
  },
  {
    slug: "appeals",
    name: "appeals",
    topic: "Ban/timeout appeals and ticket escalations needing review.",
    category: "appeals",
    sortOrder: 30,
  },
  {
    slug: "bot-ops",
    name: "bot-ops",
    topic: "Chryna config changes, Wispbyte bot status, and sync notes.",
    category: "ops",
    sortOrder: 40,
  },
] as const;

export const ALLOWED_REACTIONS = ["👍", "✅", "⚠️", "👀", "🔥", "❤️"] as const;

export const ROLE_TIER_ORDER: Record<StaffRoleTier, number> = {
  owner: 0,
  admin: 1,
  manager: 2,
  staff: 3,
  viewer: 4,
};

export async function resolveStaffIdentity(
  guildId: string,
  userId: string,
  access: DashboardGuildAccess,
): Promise<StaffIdentity | null> {
  if (access.isGlobalOwner) {
    return {
      roleLabel: "Owner",
      roleTier: "owner",
      canModerateChat: true,
      canManageChannels: true,
      canPinMessages: true,
    };
  }
  if (access.isGuildOwner) {
    return {
      roleLabel: "Server Owner",
      roleTier: "owner",
      canModerateChat: true,
      canManageChannels: true,
      canPinMessages: true,
    };
  }
  if (access.isDashboardAdministrator) {
    return {
      roleLabel: "Dashboard Admin",
      roleTier: "admin",
      canModerateChat: true,
      canManageChannels: true,
      canPinMessages: true,
    };
  }

  let customRole: { role_label: string; access_level: string } | null = null;
  if (!isDatabaseMocked()) {
    try {
      const res = await getDb().query<{ role_label: string; access_level: string }>(
        `SELECT role_label, access_level
         FROM guild_staff_access
         WHERE guild_id=$1 AND user_id=$2 AND status='active'
         LIMIT 1`,
        [guildId, userId],
      );
      customRole = res.rows[0] ?? null;
    } catch {
      customRole = null;
    }
  }

  if (customRole) {
    const tier: StaffRoleTier =
      customRole.access_level === "admin"
        ? "admin"
        : customRole.access_level === "manager"
          ? "manager"
          : customRole.access_level === "viewer"
            ? "viewer"
            : "staff";
    const label = customRole.role_label?.trim() || (tier === "admin" ? "Admin" : tier === "manager" ? "Manager" : "Staff");
    return {
      roleLabel: label.slice(0, 32),
      roleTier: tier,
      canModerateChat: tier === "admin" || tier === "manager" || access.isAdministrator,
      canManageChannels: tier === "admin" || access.isAdministrator,
      canPinMessages: tier !== "viewer",
    };
  }

  if (access.isAdministrator) {
    return {
      roleLabel: "Admin",
      roleTier: "admin",
      canModerateChat: true,
      canManageChannels: true,
      canPinMessages: true,
    };
  }
  if (access.canManageGuild) {
    return {
      roleLabel: "Manager",
      roleTier: "manager",
      canModerateChat: true,
      canManageChannels: false,
      canPinMessages: true,
    };
  }
  if (access.canManageBot || access.canAccessStaffChat) {
    return {
      roleLabel: "Bot Staff",
      roleTier: "staff",
      canModerateChat: false,
      canManageChannels: false,
      canPinMessages: true,
    };
  }

  return null;
}

export async function ensureDefaultStaffChannels(guildId: string, actorId: string) {
  if (isDatabaseMocked()) return;
  const db = getDb();
  for (const ch of DEFAULT_STAFF_CHANNELS) {
    await db.query(
      `INSERT INTO staff_chat_channels (guild_id, slug, name, topic, category, is_default, sort_order, created_by)
       VALUES ($1, $2, $3, $4, $5, TRUE, $6, $7)
       ON CONFLICT (guild_id, slug) DO NOTHING`,
      [guildId, ch.slug, ch.name, ch.topic, ch.category, ch.sortOrder, actorId],
    );
  }
}

export function slugifyChannelName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
}

export function sanitizeDisplayText(raw: string, maxLen: number): string {
  return raw.replace(/\r\n/g, "\n").trim().slice(0, maxLen);
}
