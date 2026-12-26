import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };

export async function GET(request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;

  const rangeParam = new URL(request.url).searchParams.get("range") ?? "30d";
  const days = rangeParam === "7d" ? 7 : rangeParam === "90d" ? 90 : 30;

  if (isDatabaseMocked()) {
    return NextResponse.json(
      {
        range: `${days}d`,
        available: false,
        databaseMode: "mock",
        summary: { joins: null, leaves: null, commands: null, moderation: null, tickets: null, automod: null },
        series: [],
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const db = getDb();
    const interval = `${days} days`;
    const [joins, leaves, commands, moderation, tickets, automod, daily] = await Promise.all([
      db.query(
        `SELECT COUNT(*)::int AS total FROM invite_events WHERE guild_id=$1 AND is_bot=FALSE AND joined_at >= NOW() - $2::interval`,
        [guildId, interval],
      ),
      db.query(
        `SELECT COUNT(*)::int AS total FROM invite_events WHERE guild_id=$1 AND is_bot=FALSE AND left_at >= NOW() - $2::interval`,
        [guildId, interval],
      ),
      db.query(
        `SELECT COUNT(*)::int AS total FROM command_usage WHERE guild_id=$1 AND used_at >= NOW() - $2::interval`,
        [guildId, interval],
      ),
      db.query(
        `SELECT COUNT(*)::int AS total FROM staff_actions WHERE guild_id=$1 AND created_at >= NOW() - $2::interval`,
        [guildId, interval],
      ),
      db.query(
        `SELECT COUNT(*)::int AS total FROM tickets WHERE guild_id=$1 AND created_at >= NOW() - $2::interval`,
        [guildId, interval],
      ),
      db.query(
        `SELECT COUNT(*)::int AS total FROM automod_events WHERE guild_id=$1 AND created_at >= NOW() - $2::interval`,
        [guildId, interval],
      ),
      db.query(
        `SELECT TO_CHAR(DATE_TRUNC('day', used_at), 'YYYY-MM-DD') AS day, COUNT(*)::int AS commands
         FROM command_usage WHERE guild_id=$1 AND used_at >= NOW() - $2::interval
         GROUP BY 1 ORDER BY 1 ASC`,
        [guildId, interval],
      ),
    ]);

    return NextResponse.json(
      {
        range: `${days}d`,
        available: true,
        databaseMode: "postgres",
        summary: {
          joins: Number(joins.rows[0]?.total ?? 0),
          leaves: Number(leaves.rows[0]?.total ?? 0),
          commands: Number(commands.rows[0]?.total ?? 0),
          moderation: Number(moderation.rows[0]?.total ?? 0),
          tickets: Number(tickets.rows[0]?.total ?? 0),
          automod: Number(automod.rows[0]?.total ?? 0),
        },
        series: daily.rows,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[Chryna v1] Analytics read failed:", err);
    return NextResponse.json({ error: "Could not load analytics data." }, { status: 500 });
  }
}
