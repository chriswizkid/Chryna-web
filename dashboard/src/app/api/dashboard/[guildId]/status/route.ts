import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ guildId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const { guildId } = await params;
  const authorization = await requireGuildAccess(guildId);
  if ("response" in authorization) return authorization.response;

  try {
    const db = getDb();
    const [runtimeResult, activityResult, ticketResult, commandResult] = await Promise.all([
      db.query(
        `SELECT status, bot_user_id, started_at, last_heartbeat_at,
                guild_count, total_members,
                (last_heartbeat_at >= NOW() - INTERVAL '90 seconds') AS heartbeat_fresh
         FROM bot_runtime_status WHERE id=1 LIMIT 1`,
      ),
      db.query(
        `SELECT id, event_type, payload, created_at
         FROM bot_activity
         WHERE guild_id=$1 OR guild_id IS NULL
         ORDER BY created_at DESC LIMIT 8`,
        [guildId],
      ),
      db.query(
        `SELECT COUNT(*) FILTER (WHERE status='open')::int AS active,
                COUNT(*)::int AS total
         FROM tickets WHERE guild_id=$1`,
        [guildId],
      ),
      db.query(
        `SELECT COUNT(*)::int AS total FROM command_usage
         WHERE guild_id=$1 AND used_at >= NOW() - INTERVAL '30 days'`,
        [guildId],
      ),
    ]);

    const runtime = runtimeResult.rows[0] ?? null;
    const online = Boolean(runtime?.heartbeat_fresh && runtime.status === "online");

    return NextResponse.json({
      bot: {
        online,
        status: online ? "online" : "offline",
        lastHeartbeatAt: runtime?.last_heartbeat_at ?? null,
        startedAt: runtime?.started_at ?? null,
        guildCount: Number(runtime?.guild_count ?? 0),
        totalMembers: Number(runtime?.total_members ?? 0),
        botUserId: runtime?.bot_user_id ?? null,
      },
      tickets: {
        active: Number(ticketResult.rows[0]?.active ?? 0),
        total: Number(ticketResult.rows[0]?.total ?? 0),
      },
      commandsUsed: Number(commandResult.rows[0]?.total ?? 0),
      activity: activityResult.rows,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Chryna Dashboard] Runtime status query failed:", error);
    return NextResponse.json(
      { error: "Could not read the bot's live status. Check the shared database connection." },
      { status: 503 },
    );
  }
}
