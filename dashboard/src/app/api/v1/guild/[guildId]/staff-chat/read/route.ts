import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { requireGuildAccess } from "@/lib/require-guild-access";
import { verifySameOrigin } from "@/lib/security";
import { resolveStaffIdentity } from "@/lib/staff-chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ guildId: string }> };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;

  const identity = await resolveStaffIdentity(guildId, auth.session.user.id, auth.access);
  if (!identity) {
    return NextResponse.json({ error: "You do not have access to Staff Chat." }, { status: 403 });
  }
  if (isDatabaseMocked()) {
    return NextResponse.json({ ok: true, databaseMode: "mock" });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const channelId = typeof body.channelId === "string" ? body.channelId.trim() : "";
  const lastReadMessageId = Number(body.lastReadMessageId);
  if (!uuidPattern.test(channelId) || !Number.isSafeInteger(lastReadMessageId) || lastReadMessageId < 0) {
    return NextResponse.json({ error: "Invalid read cursor." }, { status: 400 });
  }

  try {
    await getDb().query(
      `INSERT INTO staff_chat_read_state (guild_id, channel_id, user_id, last_read_message_id, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (guild_id, channel_id, user_id) DO UPDATE SET
         last_read_message_id = GREATEST(staff_chat_read_state.last_read_message_id, EXCLUDED.last_read_message_id),
         updated_at = NOW()`,
      [guildId, channelId, auth.session.user.id, lastReadMessageId],
    );
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not save read state." }, { status: 500 });
  }
}
