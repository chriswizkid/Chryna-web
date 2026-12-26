import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { enqueueSyncJob, recordAuditLog } from "@/lib/audit-sync";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };
function fail(message: string, status = 400) { return NextResponse.json({ error: message }, { status }); }

async function authorise(guildId: string) {
  const result = await requireGuildAccess(guildId);
  if ("response" in result) return { response: result.response };
  if (!result.access.canManageGuild && !result.access.canManageBot) {
    return { response: fail("You do not have permission to change invite tracking.", 403) };
  }
  return { access: result.access, userId: result.session.user.id };
}

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await authorise(guildId);
  if ("response" in auth) return auth.response;
  try {
    const db = getDb();
    const [config, totals, inviters] = await Promise.all([
      db.query("SELECT invite_tracking FROM guild_configs WHERE guild_id=$1 LIMIT 1", [guildId]),
      db.query(
        `SELECT COUNT(*) FILTER (WHERE is_bot=FALSE)::int AS total,
                COUNT(*) FILTER (WHERE is_bot=FALSE AND left_at IS NULL)::int AS active,
                COUNT(*) FILTER (WHERE is_bot=FALSE AND left_at IS NOT NULL)::int AS left
         FROM invite_events WHERE guild_id=$1`,
        [guildId],
      ),
      db.query(
        `SELECT inviter_id,COUNT(*) FILTER (WHERE is_bot=FALSE)::int AS total,
                COUNT(*) FILTER (WHERE is_bot=FALSE AND left_at IS NULL)::int AS active,
                COUNT(*) FILTER (WHERE is_bot=FALSE AND left_at IS NOT NULL)::int AS left
         FROM invite_events WHERE guild_id=$1 AND inviter_id IS NOT NULL
         GROUP BY inviter_id ORDER BY total DESC LIMIT 20`,
        [guildId],
      ),
    ]);
    const inviteSettings = config.rows[0]?.invite_tracking as { enabled?: boolean } | undefined;
    return NextResponse.json({
      enabled: inviteSettings?.enabled === true,
      totals: totals.rows[0] ?? { total: 0, active: 0, left: 0 },
      inviters: inviters.rows,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Chryna Dashboard] Invite tracking read failed:", error);
    return fail("Could not load invite tracking data.", 500);
  }
}

export async function POST(request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await authorise(guildId);
  if ("response" in auth) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return fail("Invalid request body."); }
  if (typeof body.enabled !== "boolean") return fail("Choose whether invite tracking is enabled.");
  try {
    const db = getDb();
    await db.query("INSERT INTO guild_configs (guild_id) VALUES ($1) ON CONFLICT (guild_id) DO NOTHING", [guildId]);
    await db.query(
      "UPDATE guild_configs SET invite_tracking=$2::jsonb,updated_at=NOW() WHERE guild_id=$1",
      [guildId, JSON.stringify({ enabled: body.enabled })],
    );
    const sync = await enqueueSyncJob({ guildId, resource: "invite_tracking", action: "update", payload: { enabled: body.enabled }, actorId: auth.userId });
    await recordAuditLog({ guildId, actorId: auth.userId, action: "invite_tracking.update", target: body.enabled ? "enabled" : "disabled" });
    return NextResponse.json({ ok: true, enabled: body.enabled, syncStatus: sync.status });
  } catch (error) {
    console.error("[Chryna Dashboard] Invite tracking write failed:", error);
    return fail("Could not save invite tracking settings.", 500);
  }
}
