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
  try {
    const db = getDb();
    const [top, recent, total] = await Promise.all([
      db.query(
        `SELECT command_name,COUNT(*)::int AS uses
         FROM command_usage WHERE guild_id=$1 AND used_at >= NOW() - INTERVAL '30 days'
         GROUP BY command_name ORDER BY uses DESC,command_name ASC LIMIT 20`,
        [guildId],
      ),
      db.query(
        `SELECT command_name,user_id,channel_id,used_at
         FROM command_usage WHERE guild_id=$1
         ORDER BY used_at DESC LIMIT 50`,
        [guildId],
      ),
      db.query(
        `SELECT COUNT(*)::int AS total FROM command_usage
         WHERE guild_id=$1 AND used_at >= NOW() - INTERVAL '30 days'`,
        [guildId],
      ),
    ]);
    return NextResponse.json({
      top: top.rows,
      recent: recent.rows,
      total: Number(total.rows[0]?.total ?? 0),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Chryna Dashboard] Command usage read failed:", error);
    return NextResponse.json({ error: "Could not load command activity." }, { status: 500 });
  }
}
