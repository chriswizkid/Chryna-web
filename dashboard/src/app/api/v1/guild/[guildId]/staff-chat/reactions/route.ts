import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { requireGuildAccess } from "@/lib/require-guild-access";
import { checkRateLimit, verifySameOrigin } from "@/lib/security";
import { ALLOWED_REACTIONS, resolveStaffIdentity } from "@/lib/staff-chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ guildId: string }> };
const allowedSet = new Set<string>(ALLOWED_REACTIONS);

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;

  const identity = await resolveStaffIdentity(guildId, auth.session.user.id, auth.access);
  if (!identity) return fail("You do not have access to Staff Chat.", 403);

  const rl = checkRateLimit(`staff-chat-react:${auth.session.user.id}:${guildId}`, 60, 60_000);
  if (!rl.allowed) return fail("Too many reactions. Slow down briefly.", 429);

  if (isDatabaseMocked()) return fail("Database persistence is not connected yet.", 503);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid JSON payload.");
  }

  const messageId = Number(body.messageId);
  const emoji = typeof body.emoji === "string" ? body.emoji : "";
  if (!Number.isSafeInteger(messageId) || messageId < 1) return fail("Invalid message ID.");
  if (!allowedSet.has(emoji)) return fail("Unsupported reaction.");

  const db = getDb();
  try {
    const exists = await db.query(
      "SELECT 1 FROM staff_chat_messages WHERE guild_id = $1 AND id = $2 AND deleted_at IS NULL LIMIT 1",
      [guildId, messageId],
    );
    if (!exists.rowCount) return fail("Message not found.", 404);

    const existing = await db.query(
      "SELECT 1 FROM staff_chat_reactions WHERE message_id = $1 AND guild_id = $2 AND user_id = $3 AND emoji = $4 LIMIT 1",
      [messageId, guildId, auth.session.user.id, emoji],
    );

    if (existing.rowCount) {
      await db.query(
        "DELETE FROM staff_chat_reactions WHERE message_id = $1 AND guild_id = $2 AND user_id = $3 AND emoji = $4",
        [messageId, guildId, auth.session.user.id, emoji],
      );
    } else {
      await db.query(
        "INSERT INTO staff_chat_reactions (message_id, guild_id, user_id, emoji) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
        [messageId, guildId, auth.session.user.id, emoji],
      );
    }

    const updated = await db.query<{ emoji: string; count: number; reacted: boolean }>(
      `SELECT emoji, COUNT(*)::int AS count, BOOL_OR(user_id = $3) AS reacted
       FROM staff_chat_reactions
       WHERE guild_id = $1 AND message_id = $2
       GROUP BY emoji
       ORDER BY MIN(created_at) ASC`,
      [guildId, messageId, auth.session.user.id],
    );

    return NextResponse.json({ ok: true, reactions: updated.rows });
  } catch {
    return fail("Could not update reaction.", 500);
  }
}
