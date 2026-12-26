import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { enqueueSyncJob, recordAuditLog } from "@/lib/audit-sync";
import { getDiscordBotToken } from "@/lib/integration-config";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };
const snowflake = /^\d{17,20}$/;

function error(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
async function authorised(guildId: string) {
  const result = await requireGuildAccess(guildId);
  if ("response" in result) return { response: result.response };
  if (!result.access.canManageGuild && !result.access.canManageBot) {
    return { response: error("You do not have permission to change server messages.", 403) };
  }
  return { access: result.access, userId: result.session.user.id };
}

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await authorised(guildId);
  if ("response" in auth) return auth.response;
  try {
    const result = await getDb().query(
      "SELECT welcome,goodbye FROM guild_configs WHERE guild_id=$1 LIMIT 1",
      [guildId],
    );
    return NextResponse.json({
      welcome: result.rows[0]?.welcome ?? { enabled: false, channelId: "", message: "" },
      goodbye: result.rows[0]?.goodbye ?? { enabled: false, channelId: "", message: "" },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    console.error("[Chryna Dashboard] Welcome settings read failed:", cause);
    return error("Could not load welcome and goodbye settings.", 500);
  }
}

export async function POST(request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await authorised(guildId);
  if ("response" in auth) return auth.response;

  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return error("Invalid request body."); }

  const type = body.type;
  if (type !== "welcome" && type !== "goodbye") return error("Choose welcome or goodbye.");
  const enabled = body.enabled === true;
  const channelId = typeof body.channelId === "string" ? body.channelId.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim().slice(0, 2000) : "";
  if (enabled && (!snowflake.test(channelId) || !message)) {
    return error("Choose a text channel and enter a message before enabling this feature.");
  }
  if (channelId && !snowflake.test(channelId)) return error("Choose a valid text channel.");

  if (enabled) {
    const token = getDiscordBotToken();
    if (!token) return error("The Chryna bot token is not configured on the dashboard.", 503);
    try {
      const response = await fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
        headers: { Authorization: `Bot ${token}` }, cache: "no-store",
      });
      if (!response.ok) return error("Could not verify this server's channels.", 502);
      const channels = await response.json() as Array<{ id: string; type: number }>;
      if (!channels.some((channel) => channel.id === channelId && channel.type === 0)) {
        return error("The selected destination must be a text channel in this server.");
      }
    } catch {
      return error("Could not verify this server's channels. Please retry.", 502);
    }
  }

  try {
    const db = getDb();
    await db.query("INSERT INTO guild_configs (guild_id) VALUES ($1) ON CONFLICT (guild_id) DO NOTHING", [guildId]);
    const column = type === "welcome" ? "welcome" : "goodbye";
    const value = { enabled, channelId: channelId || null, message };
    await db.query(
      `UPDATE guild_configs SET ${column}=$2::jsonb,updated_at=NOW() WHERE guild_id=$1`,
      [guildId, JSON.stringify(value)],
    );
    const sync = await enqueueSyncJob({ guildId, resource: column, action: "update", payload: value, actorId: auth.userId });
    await recordAuditLog({ guildId, actorId: auth.userId, action: `${column}.update`, target: channelId || null });
    return NextResponse.json({ ok: true, settings: value, syncStatus: sync.status });
  } catch (cause) {
    console.error("[Chryna Dashboard] Welcome settings write failed:", cause);
    return error("Could not save these settings. Please try again.", 500);
  }
}
