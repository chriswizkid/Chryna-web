import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { enqueueSyncJob, recordAuditLog } from "@/lib/audit-sync";
import { getDiscordBotToken } from "@/lib/integration-config";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };
type SavedSettings = {
  [key: string]: unknown;
  spam?: Record<string, unknown>;
  mentions?: Record<string, unknown>;
  caps?: Record<string, unknown>;
  emoji?: Record<string, unknown>;
  links?: Record<string, unknown>;
};
const snowflake = /^\d{17,20}$/;
const defaults = {
  enabled: false,
  deleteMessage: true,
  timeoutSeconds: 0,
  logChannelId: "",
  blockedWords: [] as string[],
  blockedDomains: [] as string[],
  blockInvites: false,
  spam: { enabled: false, maxMessages: 5, windowSeconds: 7, duplicateEnabled: true, duplicateLimit: 3 },
  mentions: { enabled: false, max: 5 },
  caps: { enabled: false, minLetters: 12, ratio: 0.75 },
  emoji: { enabled: false, max: 10 },
  links: { enabled: false },
  exemptRoleIds: [] as string[],
  exemptChannelIds: [] as string[],
};

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
async function authorise(guildId: string) {
  const result = await requireGuildAccess(guildId);
  if ("response" in result) return { response: result.response };
  if (!result.access.canManageGuild && !result.access.canManageBot) {
    return { response: fail("You do not have permission to manage AutoMod.", 403) };
  }
  return { access: result.access, userId: result.session.user.id };
}

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await authorise(guildId);
  if ("response" in auth) return auth.response;
  try {
    const db = getDb();
    const [config, events] = await Promise.all([
      db.query("SELECT automod FROM guild_configs WHERE guild_id=$1 LIMIT 1", [guildId]),
      db.query(
        "SELECT id,user_id,channel_id,rule,action,created_at FROM automod_events WHERE guild_id=$1 ORDER BY created_at DESC LIMIT 50",
        [guildId],
      ),
    ]);
    const saved = (config.rows[0]?.automod ?? {}) as SavedSettings;
    return NextResponse.json({
      settings: { ...defaults, ...saved,
        spam: { ...defaults.spam, ...(saved.spam ?? {}) },
        mentions: { ...defaults.mentions, ...(saved.mentions ?? {}) },
        caps: { ...defaults.caps, ...(saved.caps ?? {}) },
        emoji: { ...defaults.emoji, ...(saved.emoji ?? {}) },
        links: { ...defaults.links, ...(saved.links ?? {}) },
      },
      events: events.rows,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Chryna Dashboard] AutoMod read failed:", error);
    return fail("Could not load AutoMod settings.", 500);
  }
}

export async function POST(request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await authorise(guildId);
  if ("response" in auth) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return fail("Invalid request body."); }

  const raw = body.settings && typeof body.settings === "object" && !Array.isArray(body.settings)
    ? body.settings as Record<string, unknown> : {};
  const list = (value: unknown, maxItems: number, maxLength: number) => Array.isArray(value)
    ? value.map((item) => String(item).trim()).filter(Boolean).slice(0, maxItems).map((item) => item.slice(0, maxLength))
    : [];
  const blockedWords = list(raw.blockedWords, 50, 60);
  const blockedDomains = list(raw.blockedDomains, 50, 120).map((item) => item.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0]);
  if (blockedDomains.some((domain) => !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain))) return fail("Enter valid domain names, such as example.com.");

  const spamRaw = raw.spam && typeof raw.spam === "object" ? raw.spam as Record<string, unknown> : {};
  const mentionsRaw = raw.mentions && typeof raw.mentions === "object" ? raw.mentions as Record<string, unknown> : {};
  const capsRaw = raw.caps && typeof raw.caps === "object" ? raw.caps as Record<string, unknown> : {};
  const emojiRaw = raw.emoji && typeof raw.emoji === "object" ? raw.emoji as Record<string, unknown> : {};
  const linksRaw = raw.links && typeof raw.links === "object" ? raw.links as Record<string, unknown> : {};

  const logChannelId = typeof raw.logChannelId === "string" ? raw.logChannelId.trim() : "";
  const exemptRoleIds = list(raw.exemptRoleIds, 50, 20);
  const exemptChannelIds = list(raw.exemptChannelIds, 50, 20);
  if (logChannelId && !snowflake.test(logChannelId)) return fail("Choose a valid AutoMod log channel.");
  if ([...exemptRoleIds, ...exemptChannelIds].some((id) => !snowflake.test(id))) return fail("One of the exemption selections is invalid.");

  const settings = {
    enabled: raw.enabled === true,
    deleteMessage: raw.deleteMessage !== false,
    timeoutSeconds: Math.max(0, Math.min(3600, Number(raw.timeoutSeconds) || 0)),
    logChannelId,
    blockedWords,
    blockedDomains,
    blockInvites: raw.blockInvites === true,
    spam: {
      enabled: spamRaw.enabled === true,
      maxMessages: Math.max(2, Math.min(20, Number(spamRaw.maxMessages) || 5)),
      windowSeconds: Math.max(2, Math.min(30, Number(spamRaw.windowSeconds) || 7)),
      duplicateEnabled: spamRaw.duplicateEnabled === true,
      duplicateLimit: Math.max(2, Math.min(10, Number(spamRaw.duplicateLimit) || 3)),
    },
    mentions: { enabled: mentionsRaw.enabled === true, max: Math.max(2, Math.min(20, Number(mentionsRaw.max) || 5)) },
    caps: { enabled: capsRaw.enabled === true, minLetters: Math.max(5, Math.min(100, Number(capsRaw.minLetters) || 12)), ratio: Math.max(0.5, Math.min(1, Number(capsRaw.ratio) || 0.75)) },
    emoji: { enabled: emojiRaw.enabled === true, max: Math.max(2, Math.min(50, Number(emojiRaw.max) || 10)) },
    links: { enabled: linksRaw.enabled === true },
    exemptRoleIds,
    exemptChannelIds,
  };

  if (settings.enabled) {
    const token = getDiscordBotToken();
    if (!token) return fail("The Chryna bot token is not configured on the dashboard.", 503);
    try {
      const headers = { Authorization: "Bot " + token };
      const [channelResponse, roleResponse] = await Promise.all([
        fetch("https://discord.com/api/v10/guilds/" + guildId + "/channels", { headers, cache: "no-store" }),
        fetch("https://discord.com/api/v10/guilds/" + guildId + "/roles", { headers, cache: "no-store" }),
      ]);
      if (!channelResponse.ok || !roleResponse.ok) return fail("Could not verify this server's channels and roles.", 502);
      const channels = await channelResponse.json() as Array<{ id: string; type: number }>;
      const roles = await roleResponse.json() as Array<{ id: string }>;
      const textChannels = new Set(channels.filter((channel) => channel.type === 0).map((channel) => channel.id));
      const roleIds = new Set(roles.map((role) => role.id));
      if (logChannelId && !textChannels.has(logChannelId)) return fail("The AutoMod log destination must be a text channel in this server.");
      if (exemptChannelIds.some((id) => !textChannels.has(id))) return fail("An exempt channel does not belong to this server.");
      if (exemptRoleIds.some((id) => !roleIds.has(id))) return fail("An exempt role does not belong to this server.");
    } catch {
      return fail("Could not verify this server's resources. Please retry.", 502);
    }
  }

  try {
    const db = getDb();
    await db.query("INSERT INTO guild_configs (guild_id) VALUES ($1) ON CONFLICT (guild_id) DO NOTHING", [guildId]);
    await db.query("UPDATE guild_configs SET automod=$2::jsonb,updated_at=NOW() WHERE guild_id=$1", [guildId, JSON.stringify(settings)]);
    const sync = await enqueueSyncJob({ guildId, resource: "automod", action: "update", payload: settings, actorId: auth.userId });
    await recordAuditLog({ guildId, actorId: auth.userId, action: "automod.update", target: settings.enabled ? "enabled" : "disabled" });
    return NextResponse.json({ ok: true, settings, syncStatus: sync.status });
  } catch (error) {
    console.error("[Chryna Dashboard] AutoMod save failed:", error);
    return fail("Could not save AutoMod settings.", 500);
  }
}
