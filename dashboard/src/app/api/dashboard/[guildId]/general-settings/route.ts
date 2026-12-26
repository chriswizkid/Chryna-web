import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { enqueueSyncJob, recordAuditLog } from "@/lib/audit-sync";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
async function authorise(guildId: string) {
  const result = await requireGuildAccess(guildId);
  if ("response" in result) return { response: result.response };
  if (!result.access.canManageGuild && !result.access.canManageBot) {
    return { response: fail("You do not have permission to change server settings.", 403) };
  }
  return { access: result.access, userId: result.session.user.id };
}

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await authorise(guildId);
  if ("response" in auth) return auth.response;
  try {
    const result = await getDb().query("SELECT prefix FROM guild_configs WHERE guild_id=$1 LIMIT 1", [guildId]);
    return NextResponse.json({ prefix: result.rows[0]?.prefix ?? "-" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Chryna Dashboard] General settings read failed:", error);
    return fail("Could not load general settings.", 500);
  }
}

export async function POST(request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await authorise(guildId);
  if ("response" in auth) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return fail("Invalid request body."); }
  const prefix = typeof body.prefix === "string" ? body.prefix.trim() : "";
  if (prefix.length < 1 || prefix.length > 5 || /\s/.test(prefix)) {
    return fail("Choose a prefix between 1 and 5 characters with no spaces.");
  }
  try {
    const db = getDb();
    await db.query("INSERT INTO guild_configs (guild_id) VALUES ($1) ON CONFLICT (guild_id) DO NOTHING", [guildId]);
    await db.query("UPDATE guild_configs SET prefix=$2,updated_at=NOW() WHERE guild_id=$1", [guildId, prefix]);
    const sync = await enqueueSyncJob({ guildId, resource: "general_settings", action: "prefix.update", payload: { prefix }, actorId: auth.userId });
    await recordAuditLog({ guildId, actorId: auth.userId, action: "settings.prefix.update", target: prefix });
    return NextResponse.json({ ok: true, prefix, syncStatus: sync.status });
  } catch (error) {
    console.error("[Chryna Dashboard] General settings write failed:", error);
    return fail("Could not save the server prefix.", 500);
  }
}
