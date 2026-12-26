import { NextResponse } from "next/server";
import {
  describeDatabaseError,
  describeDatabaseReason,
  getDatabaseMockReason,
  getDb,
  isDatabaseMocked,
} from "@/lib/db";
import { requireGuildAccess } from "@/lib/require-guild-access";
import { enqueueSyncJob, recordAuditLog } from "@/lib/audit-sync";
import { callBotApi } from "@/lib/integrations";
import { checkRateLimit, verifySameOrigin } from "@/lib/security";
import {
  resolveStaffIdentity,
  sanitizeDisplayText,
} from "@/lib/staff-chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ guildId: string }> };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedPriorities = new Set(["normal", "important", "urgent", "resolved"]);

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

type RawMsgRow = {
  id: string;
  channel_id: string;
  author_id: string;
  author_name: string;
  author_avatar: string | null;
  author_role: string;
  author_role_tier: string;
  content: string;
  priority: string;
  reply_to_id: string | null;
  reply_author_name: string | null;
  reply_author_role: string | null;
  reply_author_role_tier: string | null;
  reply_content: string | null;
  is_pinned: boolean;
  pinned_by: string | null;
  pinned_at: string | null;
  edited_at: string | null;
  discord_relay_status: string;
  created_at: string;
};

async function attachReactions(guildId: string, userId: string, rows: RawMsgRow[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => Number(r.id)).filter((n) => Number.isSafeInteger(n) && n > 0);
  if (ids.length === 0) return rows.map((r) => ({ ...r, reactions: [] }));

  const reactRes = await getDb().query<{
    message_id: string;
    emoji: string;
    count: number;
    reacted: boolean;
  }>(
    `SELECT
       message_id::text AS message_id,
       emoji,
       COUNT(*)::int AS count,
       BOOL_OR(user_id = $3) AS reacted
     FROM staff_chat_reactions
     WHERE guild_id = $1 AND message_id = ANY($2::bigint[])
     GROUP BY message_id, emoji
     ORDER BY MIN(created_at) ASC`,
    [guildId, ids, userId],
  );

  const map = new Map<string, Array<{ emoji: string; count: number; reacted: boolean }>>();
  for (const r of reactRes.rows) {
    const arr = map.get(r.message_id) ?? [];
    arr.push({ emoji: r.emoji, count: Number(r.count), reacted: Boolean(r.reacted) });
    map.set(r.message_id, arr);
  }

  return rows.map((row) => ({
    id: String(row.id),
    channel_id: row.channel_id,
    author_id: row.author_id,
    author_name: row.author_name,
    author_avatar: row.author_avatar,
    author_role: row.author_role,
    author_role_tier: row.author_role_tier,
    content: row.content,
    priority: row.priority,
    reply_to: row.reply_to_id
      ? {
          id: String(row.reply_to_id),
          author_name: row.reply_author_name ?? "Deleted message",
          author_role: row.reply_author_role ?? "Staff",
          author_role_tier: row.reply_author_role_tier ?? "staff",
          content: row.reply_content ? row.reply_content.slice(0, 140) : "(message removed)",
        }
      : null,
    is_pinned: Boolean(row.is_pinned),
    pinned_by: row.pinned_by,
    pinned_at: row.pinned_at,
    edited_at: row.edited_at,
    discord_relay_status: row.discord_relay_status,
    created_at: row.created_at,
    reactions: map.get(String(row.id)) ?? [],
  }));
}

export async function GET(request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;

  const identity = await resolveStaffIdentity(guildId, auth.session.user.id, auth.access);
  if (!identity) return fail("You do not have access to Staff Chat.", 403);

  const url = new URL(request.url);
  const channelId = url.searchParams.get("channelId") ?? "";
  const searchQuery = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const pinnedOnly = url.searchParams.get("pinned") === "true";
  const priorityFilter = url.searchParams.get("priority") ?? "";
  const afterId = Number(url.searchParams.get("after") ?? 0);
  const beforeId = Number(url.searchParams.get("before") ?? 0);
  const limit = Math.max(10, Math.min(100, Number(url.searchParams.get("limit")) || 60));

  if (isDatabaseMocked()) {
    return NextResponse.json(
      { messages: [], pinnedCount: 0, databaseMode: "mock" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!uuidPattern.test(channelId)) return fail("Select a valid Staff Chat channel.");

  try {
    const db = getDb();
    const values: unknown[] = [guildId, channelId];
    const filters: string[] = ["m.guild_id = $1", "m.channel_id = $2", "m.deleted_at IS NULL"];

    if (pinnedOnly) filters.push("m.is_pinned = TRUE");
    if (priorityFilter && allowedPriorities.has(priorityFilter)) {
      values.push(priorityFilter);
      filters.push(`m.priority = $${values.length}`);
    }
    if (searchQuery) {
      values.push(`%${searchQuery.replace(/[%_\\]/g, "\\$&")}%`);
      filters.push(`(m.content ILIKE $${values.length} ESCAPE '\\' OR m.author_name ILIKE $${values.length} ESCAPE '\\' OR m.author_role ILIKE $${values.length} ESCAPE '\\')`);
    }
    if (Number.isSafeInteger(afterId) && afterId > 0) {
      values.push(afterId);
      filters.push(`m.id > $${values.length}`);
    } else if (Number.isSafeInteger(beforeId) && beforeId > 0) {
      values.push(beforeId);
      filters.push(`m.id < $${values.length}`);
    }

    values.push(limit);
    const limitIdx = values.length;

    const orderDir = Number.isSafeInteger(afterId) && afterId > 0 ? "ASC" : "DESC";

    const [msgRes, pinCountRes] = await Promise.all([
      db.query<RawMsgRow>(
        `SELECT
           m.id::text AS id,
           m.channel_id,
           m.author_id,
           m.author_name,
           m.author_avatar,
           m.author_role,
           m.author_role_tier,
           m.content,
           m.priority,
           m.reply_to_id::text AS reply_to_id,
           rm.author_name AS reply_author_name,
           rm.author_role AS reply_author_role,
           rm.author_role_tier AS reply_author_role_tier,
           CASE WHEN rm.deleted_at IS NULL THEN rm.content ELSE NULL END AS reply_content,
           m.is_pinned,
           m.pinned_by,
           m.pinned_at,
           m.edited_at,
           m.discord_relay_status,
           m.created_at
         FROM staff_chat_messages m
         LEFT JOIN staff_chat_messages rm
           ON rm.id = m.reply_to_id AND rm.guild_id = m.guild_id
         WHERE ${filters.join(" AND ")}
         ORDER BY m.id ${orderDir}
         LIMIT $${limitIdx}`,
        values,
      ),
      db.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM staff_chat_messages
         WHERE guild_id = $1 AND channel_id = $2 AND is_pinned = TRUE AND deleted_at IS NULL`,
        [guildId, channelId],
      ),
    ]);

    const ordered = orderDir === "DESC" ? [...msgRes.rows].reverse() : msgRes.rows;
    const messages = await attachReactions(guildId, auth.session.user.id, ordered);

    return NextResponse.json(
      {
        messages,
        pinnedCount: Number(pinCountRes.rows[0]?.count ?? 0),
        databaseMode: "postgres",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[Chryna StaffChat] Messages load failed:", err);
    return fail(describeDatabaseError(err, "Could not load Staff Chat messages."), 500);
  }
}

export async function POST(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;

  const identity = await resolveStaffIdentity(guildId, auth.session.user.id, auth.access);
  if (!identity) return fail("You do not have access to Staff Chat.", 403);
  if (identity.roleTier === "viewer") {
    return fail("Viewers can read Staff Chat but cannot post messages.", 403);
  }

  const rl = checkRateLimit(`staff-chat-msg:${auth.session.user.id}:${guildId}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Slow down — try again in ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }

  if (isDatabaseMocked()) {
    return fail(describeDatabaseReason(getDatabaseMockReason()), 503);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid JSON payload.");
  }

  const channelId = typeof body.channelId === "string" ? body.channelId.trim() : "";
  const content = typeof body.content === "string" ? sanitizeDisplayText(body.content, 2000) : "";
  const priority =
    typeof body.priority === "string" && allowedPriorities.has(body.priority)
      ? body.priority
      : "normal";
  const replyToIdRaw = body.replyToId !== undefined && body.replyToId !== null && body.replyToId !== ""
    ? Number(body.replyToId)
    : null;

  if (!uuidPattern.test(channelId)) return fail("Choose a valid Staff Chat channel.");
  if (!content) return fail("Type a message before sending.");
  if (replyToIdRaw !== null && (!Number.isSafeInteger(replyToIdRaw) || replyToIdRaw < 1)) {
    return fail("Invalid reply target.");
  }

  const db = getDb();
  try {
    const [chRes, settingsRes] = await Promise.all([
      db.query<{ id: string; slug: string }>(
        "SELECT id, slug FROM staff_chat_channels WHERE guild_id = $1 AND id = $2 AND is_archived = FALSE LIMIT 1",
        [guildId, channelId],
      ),
      db.query<{
        relay_enabled: boolean;
        relay_urgent_only: boolean;
        relay_channel_id: string | null;
        slow_mode_seconds: number;
      }>(
        "SELECT relay_enabled, relay_urgent_only, relay_channel_id, slow_mode_seconds FROM staff_chat_settings WHERE guild_id = $1 LIMIT 1",
        [guildId],
      ),
    ]);

    if (!chRes.rowCount) return fail("Staff Chat channel not found.", 404);
    const channelSlug = chRes.rows[0].slug;
    const settings = settingsRes.rows[0];

    // Server-side slow mode enforcement (owners/admins exempt)
    if (
      settings &&
      settings.slow_mode_seconds > 0 &&
      identity.roleTier !== "owner" &&
      identity.roleTier !== "admin"
    ) {
      const lastRes = await db.query<{ created_at: string }>(
        `SELECT created_at FROM staff_chat_messages
         WHERE guild_id = $1 AND channel_id = $2 AND author_id = $3 AND deleted_at IS NULL
         ORDER BY id DESC LIMIT 1`,
        [guildId, channelId, auth.session.user.id],
      );
      if (lastRes.rows[0]) {
        const elapsed = (Date.now() - new Date(lastRes.rows[0].created_at).getTime()) / 1000;
        if (elapsed < settings.slow_mode_seconds) {
          const wait = Math.ceil(settings.slow_mode_seconds - elapsed);
          return NextResponse.json(
            { error: `Slow mode is active. Wait ${wait}s before sending another message.` },
            { status: 429 },
          );
        }
      }
    }

    if (replyToIdRaw !== null) {
      const replyCheck = await db.query(
        "SELECT 1 FROM staff_chat_messages WHERE guild_id = $1 AND channel_id = $2 AND id = $3 AND deleted_at IS NULL LIMIT 1",
        [guildId, channelId, replyToIdRaw],
      );
      if (!replyCheck.rowCount) return fail("The message you are replying to no longer exists.", 404);
    }

    const authorName = (auth.session.user.global_name || auth.session.user.username).slice(0, 64);

    // Optional relay to Discord via configured bot API
    let relayStatus: "skipped" | "sent" | "failed" | "pending_sync" = "skipped";
    const shouldRelay =
      Boolean(settings?.relay_enabled) &&
      (!settings?.relay_urgent_only || priority === "urgent" || priority === "important");

    if (shouldRelay) {
      const relayResult = await callBotApi(`/guilds/${guildId}/staff-chat/relay`, {
        method: "POST",
        body: {
          channelSlug,
          discordChannelId: settings?.relay_channel_id ?? null,
          authorId: auth.session.user.id,
          authorName,
          authorRole: identity.roleLabel,
          priority,
          content,
        },
      });
      if (relayResult.ok) {
        relayStatus = "sent";
      } else {
        relayStatus = "pending_sync";
        await enqueueSyncJob({
          guildId,
          resource: "staff_chat_relay",
          action: "relay",
          payload: {
            channelSlug,
            discordChannelId: settings?.relay_channel_id ?? null,
            authorName,
            authorRole: identity.roleLabel,
            priority,
            content,
          },
          actorId: auth.session.user.id,
          skipPush: true,
        });
      }
    }

    const insertRes = await db.query<RawMsgRow>(
      `WITH inserted AS (
         INSERT INTO staff_chat_messages
           (guild_id, channel_id, author_id, author_name, author_avatar, author_role, author_role_tier, content, priority, reply_to_id, discord_relay_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING *
       )
       SELECT
         i.id::text AS id,
         i.channel_id,
         i.author_id,
         i.author_name,
         i.author_avatar,
         i.author_role,
         i.author_role_tier,
         i.content,
         i.priority,
         i.reply_to_id::text AS reply_to_id,
         rm.author_name AS reply_author_name,
         rm.author_role AS reply_author_role,
         rm.author_role_tier AS reply_author_role_tier,
         CASE WHEN rm.deleted_at IS NULL THEN rm.content ELSE NULL END AS reply_content,
         i.is_pinned,
         i.pinned_by,
         i.pinned_at,
         i.edited_at,
         i.discord_relay_status,
         i.created_at
       FROM inserted i
       LEFT JOIN staff_chat_messages rm
         ON rm.id = i.reply_to_id AND rm.guild_id = i.guild_id`,
      [
        guildId,
        channelId,
        auth.session.user.id,
        authorName,
        auth.session.user.avatar,
        identity.roleLabel,
        identity.roleTier,
        content,
        priority,
        replyToIdRaw,
        relayStatus,
      ],
    );

    const [message] = await attachReactions(guildId, auth.session.user.id, insertRes.rows);

    await db.query(
      `INSERT INTO staff_chat_read_state (guild_id, channel_id, user_id, last_read_message_id, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (guild_id, channel_id, user_id) DO UPDATE SET
         last_read_message_id = GREATEST(staff_chat_read_state.last_read_message_id, EXCLUDED.last_read_message_id),
         updated_at = NOW()`,
      [guildId, channelId, auth.session.user.id, Number(message.id)],
    );

    return NextResponse.json({ ok: true, message }, { status: 201 });
  } catch (err) {
    console.error("[Chryna StaffChat] Send failed:", err);
    return fail("Could not send message.", 500);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;

  const identity = await resolveStaffIdentity(guildId, auth.session.user.id, auth.access);
  if (!identity) return fail("You do not have access to Staff Chat.", 403);
  if (isDatabaseMocked()) return fail("Database persistence is not connected yet.", 503);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid JSON payload.");
  }

  const messageId = Number(body.messageId);
  if (!Number.isSafeInteger(messageId) || messageId < 1) return fail("Invalid message ID.");

  const db = getDb();
  try {
    const existingRes = await db.query<{
      id: string;
      author_id: string;
      content: string;
      is_pinned: boolean;
      priority: string;
    }>(
      "SELECT id::text, author_id, content, is_pinned, priority FROM staff_chat_messages WHERE guild_id = $1 AND id = $2 AND deleted_at IS NULL LIMIT 1",
      [guildId, messageId],
    );
    if (!existingRes.rowCount) return fail("Message not found.", 404);
    const existing = existingRes.rows[0];

    const isPinAction = typeof body.isPinned === "boolean";
    const isContentEdit = typeof body.content === "string";
    const isPriorityUpdate = typeof body.priority === "string" && allowedPriorities.has(body.priority);

    if (isContentEdit && existing.author_id !== auth.session.user.id) {
      return fail("You can only edit your own messages.", 403);
    }

    if (isPinAction) {
      const settingsRes = await db.query<{ allow_staff_pin: boolean }>(
        "SELECT allow_staff_pin FROM staff_chat_settings WHERE guild_id = $1 LIMIT 1",
        [guildId],
      );
      const allowStaffPin = settingsRes.rows[0]?.allow_staff_pin !== false;
      if (!identity.canModerateChat && !(allowStaffPin && identity.canPinMessages)) {
        return fail("You do not have permission to pin messages.", 403);
      }
    }

    if (isPriorityUpdate && existing.author_id !== auth.session.user.id && !identity.canModerateChat) {
      return fail("Only moderators or the author can change message status.", 403);
    }

    const newContent = isContentEdit ? sanitizeDisplayText(String(body.content), 2000) : existing.content;
    if (isContentEdit && !newContent) return fail("Message content cannot be empty.");
    const newPinned = isPinAction ? Boolean(body.isPinned) : existing.is_pinned;
    const newPriority = isPriorityUpdate ? String(body.priority) : existing.priority;

    const updated = await db.query(
      `UPDATE staff_chat_messages
       SET content = $3,
           edited_at = CASE WHEN $4 THEN NOW() ELSE edited_at END,
           is_pinned = $5,
           pinned_by = CASE WHEN $6 THEN (CASE WHEN $5 THEN $7 ELSE NULL END) ELSE pinned_by END,
           pinned_at = CASE WHEN $6 THEN (CASE WHEN $5 THEN NOW() ELSE NULL END) ELSE pinned_at END,
           priority = $8
       WHERE guild_id = $1 AND id = $2
       RETURNING id::text AS id, content, is_pinned, pinned_by, pinned_at, edited_at, priority`,
      [
        guildId,
        messageId,
        newContent,
        isContentEdit,
        newPinned,
        isPinAction,
        auth.session.user.id,
        newPriority,
      ],
    );

    if (isPinAction) {
      await recordAuditLog({
        guildId,
        actorId: auth.session.user.id,
        action: newPinned ? "staff_chat.message.pin" : "staff_chat.message.unpin",
        target: String(messageId),
      });
    }

    return NextResponse.json({ ok: true, message: updated.rows[0] });
  } catch {
    return fail("Could not update message.", 500);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;

  const identity = await resolveStaffIdentity(guildId, auth.session.user.id, auth.access);
  if (!identity) return fail("You do not have access to Staff Chat.", 403);
  if (isDatabaseMocked()) return fail("Database persistence is not connected yet.", 503);

  const messageId = Number(new URL(request.url).searchParams.get("messageId"));
  if (!Number.isSafeInteger(messageId) || messageId < 1) return fail("Invalid message ID.");

  const db = getDb();
  try {
    const existing = await db.query<{ author_id: string }>(
      "SELECT author_id FROM staff_chat_messages WHERE guild_id = $1 AND id = $2 AND deleted_at IS NULL LIMIT 1",
      [guildId, messageId],
    );
    if (!existing.rowCount) return fail("Message not found.", 404);

    if (existing.rows[0].author_id !== auth.session.user.id && !identity.canModerateChat) {
      return fail("You can only delete your own messages.", 403);
    }

    await db.query(
      "UPDATE staff_chat_messages SET deleted_at = NOW(), is_pinned = FALSE WHERE guild_id = $1 AND id = $2",
      [guildId, messageId],
    );
    await recordAuditLog({
      guildId,
      actorId: auth.session.user.id,
      action: "staff_chat.message.delete",
      target: String(messageId),
    });
    return NextResponse.json({ ok: true });
  } catch {
    return fail("Could not delete message.", 500);
  }
}
