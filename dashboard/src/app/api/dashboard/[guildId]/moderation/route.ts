import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const authorization = await requireGuildAccess(guildId);
  if ("response" in authorization) return authorization.response;
  if (!authorization.access.canManageGuild && !authorization.access.canManageBot) {
    return NextResponse.json({ error: "You do not have permission to view moderation history." }, { status: 403 });
  }

  try {
    const db = getDb();
    const [actions, warnings, counts] = await Promise.all([
      db.query(
        `SELECT id,moderator_id,target_id,action,reason,created_at
         FROM staff_actions WHERE guild_id=$1
         ORDER BY created_at DESC LIMIT 50`,
        [guildId],
      ),
      db.query(
        `SELECT id,user_id,moderator_id,reason,created_at
         FROM warnings WHERE guild_id=$1
         ORDER BY created_at DESC LIMIT 50`,
        [guildId],
      ),
      db.query(
        `SELECT action,COUNT(*)::int AS total FROM staff_actions
         WHERE guild_id=$1 AND created_at >= NOW() - INTERVAL '30 days'
         GROUP BY action ORDER BY total DESC`,
        [guildId],
      ),
    ]);
    return NextResponse.json({
      actions: actions.rows,
      warnings: warnings.rows,
      counts: counts.rows,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Chryna Dashboard] Moderation history read failed:", error);
    return NextResponse.json({ error: "Could not load moderation history." }, { status: 500 });
  }
}
