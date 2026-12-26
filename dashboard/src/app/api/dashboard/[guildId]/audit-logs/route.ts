import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getDiscordBotToken } from "@/lib/integration-config";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };
const snowflake = /^\d{17,20}$/;
const groups = ["messages", "members", "channels", "roles", "bans"] as const;

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
async function authorise(guildId: string) {
  const result = await requireGuildAccess(guildId);
  if ("response" in result) return { response: result.response };
  if (!result.access.canManageGuild && !result.access.canManageBot) {
    return { response: fail("You do not have permission to change audit log settings.", 403) };
  }
  return { access: result.access };
}

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await authorise(guildId);
  if ("response" in auth) return auth.response;
  try {
    const result = await getDb().query("SELECT audit_logs FROM guild_configs WHERE guild_id=$1 LIMIT 1", [guildId]);
    return NextResponse.json({
      settings: result.rows[0]?.audit_logs ?? {
        enabled: false, channelId: "",
        events: { messages: false, members: false, channels: false, roles: false, bans: false },
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Chryna Dashboard] Audit settings read failed:", error);
    return fail("Could not load audit log settings.", 500);
  }
}

export async function POST(request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await authorise(guildId);
  if ("response" in auth) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return fail("Invalid request body."); }

  const enabled = body.enabled === true;
  const channelId = typeof body.channelId === "string" ? body.channelId.trim() : "";
  const rawEvents = body.events && typeof body.events === "object" && !Array.isArray(body.events)
    ? body.events as Record<string, unknown> : {};
  const events = Object.fromEntries(groups.map((group) => [group, rawEvents[group] === true]));
  if (enabled && (!snowflake.test(channelId) || !groups.some((group) => events[group]))) {
    return fail("Choose a text channel and enable at least one event group.");
  }
  if (channelId && !snowflake.test(channelId)) return fail("Choose a valid text channel.");

  if (enabled) {
    const token = getDiscordBotToken();
    if (!token) return fail("The Chryna bot token is not configured on the dashboard.", 503);
    try {
      const response = await fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
        headers: { Authorization: `Bot ${token}` }, cache: "no-store",
      });
      if (!response.ok) return fail("Could not verify this server's channels.", 502);
      const channels = await response.json() as Array<{ id: string; type: number }>;
      if (!channels.some((channel) => channel.id === channelId && channel.type === 0)) {
        return fail("The audit log destination must be a text channel in this server.");
      }
    } catch {
      return fail("Could not verify this server's channels. Please retry.", 502);
    }
  }

  try {
    const db = getDb();
    await db.query("INSERT INTO guild_configs (guild_id) VALUES ($1) ON CONFLICT (guild_id) DO NOTHING", [guildId]);
    const settings = { enabled, channelId: channelId || null, events };
    await db.query("UPDATE guild_configs SET audit_logs=$2::jsonb,updated_at=NOW() WHERE guild_id=$1", [guildId, JSON.stringify(settings)]);
    return NextResponse.json({ ok: true, settings });
  } catch (error) {
    console.error("[Chryna Dashboard] Audit settings write failed:", error);
    return fail("Could not save audit log settings.", 500);
  }
}
