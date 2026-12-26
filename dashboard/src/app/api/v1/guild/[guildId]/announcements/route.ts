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
import { checkRateLimit, safeImageUrl, verifySameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const snowflake = /^\d{17,20}$/;
const hexColor = /^#[0-9a-f]{6}$/i;

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) {
    return NextResponse.json(
      {
        announcements: [],
        databaseMode: "mock",
        databaseReason: describeDatabaseReason(getDatabaseMockReason()),
        canManageAnnouncements: auth.access.canManageAnnouncements,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const res = await getDb().query(
      `SELECT id, title, content, channel_id, embed_color, embed_image_url, status, scheduled_for, sent_at, last_error, created_by, created_at, updated_at
       FROM announcements WHERE guild_id=$1 ORDER BY created_at DESC LIMIT 50`,
      [guildId],
    );
    return NextResponse.json(
      {
        announcements: res.rows,
        databaseMode: "postgres",
        canManageAnnouncements: auth.access.canManageAnnouncements,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return fail(describeDatabaseError(err, "Could not load announcements."), 500);
  }
}

export async function POST(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageAnnouncements) {
    return fail("Only owners or users granted Announcement permission in the Owner Panel can post announcements.", 403);
  }
  const rl = checkRateLimit(`announcements:${auth.session.user.id}:${guildId}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid JSON payload.");
  }

  const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
  const content = typeof body.content === "string" ? body.content.trim().slice(0, 4000) : "";
  const channelId = typeof body.channelId === "string" ? body.channelId.trim() : "";
  const embedColor =
    typeof body.embedColor === "string" && hexColor.test(body.embedColor)
      ? body.embedColor
      : "#6366f1";
  const imageRaw = typeof body.embedImageUrl === "string" ? body.embedImageUrl.trim() : "";
  const embedImageUrl = imageRaw ? safeImageUrl(imageRaw) : null;
  const mode = body.mode === "send" || body.mode === "schedule" ? body.mode : "draft";
  const scheduledFor =
    mode === "schedule" && typeof body.scheduledFor === "string" && body.scheduledFor
      ? new Date(body.scheduledFor)
      : null;

  if (!title || !content) return fail("Enter both a title and announcement content.");
  if (imageRaw && !embedImageUrl) return fail("Embed image URL must be a valid HTTP(S) URL.");
  if (mode !== "draft" && !snowflake.test(channelId)) {
    return fail("Select a valid destination channel before scheduling or sending.");
  }
  if (mode === "schedule" && (!scheduledFor || Number.isNaN(scheduledFor.getTime()) || scheduledFor.getTime() <= Date.now())) {
    return fail("Choose a future date and time for scheduled announcements.");
  }

  if (isDatabaseMocked()) {
    return fail(describeDatabaseReason(getDatabaseMockReason()), 503);
  }

  let status: "draft" | "scheduled" | "pending_sync" | "sent" | "failed" =
    mode === "draft" ? "draft" : mode === "schedule" ? "scheduled" : "pending_sync";
  let lastError: string | null = null;
  let sentAt: string | null = null;

  if (mode === "send") {
    const botResult = await callBotApi(`/guilds/${guildId}/announcements`, {
      method: "POST",
      body: { title, content, channelId, embedColor, embedImageUrl },
    });
    if (botResult.ok) {
      status = "sent";
      sentAt = new Date().toISOString();
    } else {
      status = "pending_sync";
      lastError = botResult.error;
    }
  }

  try {
    const res = await getDb().query(
      `INSERT INTO announcements (guild_id, title, content, channel_id, embed_color, embed_image_url, status, scheduled_for, sent_at, last_error, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id, title, content, channel_id, embed_color, embed_image_url, status, scheduled_for, sent_at, last_error, created_at`,
      [
        guildId,
        title,
        content,
        channelId || null,
        embedColor,
        embedImageUrl,
        status,
        scheduledFor ? scheduledFor.toISOString() : null,
        sentAt,
        lastError,
        auth.session.user.id,
      ],
    );
    if (status === "pending_sync" || status === "scheduled") {
      await enqueueSyncJob({
        guildId,
        resource: "announcements",
        action: mode,
        payload: { announcementId: res.rows[0]?.id, scheduledFor: scheduledFor?.toISOString() ?? null },
        actorId: auth.session.user.id,
      });
    }
    await recordAuditLog({
      guildId,
      actorId: auth.session.user.id,
      action: `announcement.${mode}`,
      target: title,
    });
    return NextResponse.json(
      { ok: true, announcement: res.rows[0], syncState: status },
      { status: 201 },
    );
  } catch {
    return fail("Could not save announcement.", 500);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageAnnouncements) {
    return fail("Only owners or users granted Announcement permission in the Owner Panel can delete announcements.", 403);
  }
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!uuidPattern.test(id)) return fail("Invalid announcement ID.");
  if (isDatabaseMocked()) return fail("Database persistence is not connected yet.", 503);
  try {
    const res = await getDb().query(
      "DELETE FROM announcements WHERE guild_id=$1 AND id=$2 RETURNING id",
      [guildId, id],
    );
    if (!res.rowCount) return fail("Announcement not found.", 404);
    await recordAuditLog({
      guildId,
      actorId: auth.session.user.id,
      action: "announcement.delete",
      target: id,
    });
    return NextResponse.json({ ok: true });
  } catch {
    return fail("Could not delete announcement.", 500);
  }
}
