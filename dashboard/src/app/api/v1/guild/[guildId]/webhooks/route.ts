import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { requireGuildAccess } from "@/lib/require-guild-access";
import { recordAuditLog, enqueueSyncJob } from "@/lib/audit-sync";
import {
  checkRateLimit,
  maskWebhookUrl,
  validateSafeWebhookUrl,
  verifySameOrigin,
} from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const snowflake = /^\d{17,20}$/;
const allowedEvents = new Set([
  "moderation",
  "tickets",
  "automod",
  "members",
  "announcements",
  "system",
]);

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageGuild && !auth.access.canManageBot) {
    return fail("You do not have permission to view webhooks.", 403);
  }
  if (isDatabaseMocked()) {
    return NextResponse.json(
      { webhooks: [], deliveries: [], databaseMode: "mock" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const db = getDb();
    const [hooks, deliveries] = await Promise.all([
      db.query(
        `SELECT id, name, channel_id, masked_url, events, enabled, last_status, last_error, created_at, updated_at
         FROM guild_webhooks WHERE guild_id=$1 ORDER BY created_at DESC`,
        [guildId],
      ),
      db.query(
        `SELECT d.id, d.webhook_id, d.event_type, d.status, d.response_code, d.error_message, d.created_at
         FROM webhook_deliveries d WHERE d.guild_id=$1 ORDER BY d.created_at DESC LIMIT 30`,
        [guildId],
      ),
    ]);
    return NextResponse.json(
      { webhooks: hooks.rows, deliveries: deliveries.rows, databaseMode: "postgres" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[Chryna v1] Webhooks read failed:", err);
    return fail("Could not load webhooks.", 500);
  }
}

export async function POST(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageGuild && !auth.access.canManageBot) {
    return fail("You do not have permission to manage webhooks.", 403);
  }
  const rl = checkRateLimit(`webhooks:${auth.session.user.id}:${guildId}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many webhook requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid JSON payload.");
  }

  if (body.action === "test") {
    return fail(
      "Live webhook test delivery is unavailable until a real bot/webhook delivery worker and database are connected.",
      503,
    );
  }

  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  const urlRaw = typeof body.url === "string" ? body.url.trim() : "";
  const channelId = typeof body.channelId === "string" ? body.channelId.trim() : "";
  const enabled = body.enabled !== false;
  const events = Array.isArray(body.events)
    ? [...new Set(body.events.map(String).filter((e) => allowedEvents.has(e)))]
    : [];

  if (!name) return fail("Enter a name for this webhook.");
  if (channelId && !snowflake.test(channelId)) return fail("Select a valid text channel.");
  const validated = validateSafeWebhookUrl(urlRaw);
  if (!validated.ok) return fail(validated.error);
  if (!events.length) return fail("Select at least one event type.");

  if (isDatabaseMocked()) {
    return fail(
      "Database persistence is not connected yet (mock mode active). Connect DATABASE_URL to save webhooks.",
      503,
    );
  }

  const maskedUrl = maskWebhookUrl(validated.url.toString());
  try {
    const res = await getDb().query(
      `INSERT INTO guild_webhooks (guild_id, name, channel_id, masked_url, events, enabled, created_by)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
       RETURNING id, name, channel_id, masked_url, events, enabled, last_status, last_error, created_at`,
      [guildId, name, channelId || null, maskedUrl, JSON.stringify(events), enabled, auth.session.user.id],
    );
    await enqueueSyncJob({
      guildId,
      resource: "webhooks",
      action: "upsert",
      payload: { webhookId: res.rows[0]?.id },
      actorId: auth.session.user.id,
    });
    await recordAuditLog({
      guildId,
      actorId: auth.session.user.id,
      action: "webhook.create",
      target: name,
    });
    return NextResponse.json({ ok: true, webhook: res.rows[0] }, { status: 201 });
  } catch (err) {
    console.error("[Chryna v1] Webhook create failed:", err);
    return fail("Could not save webhook configuration.", 500);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageGuild && !auth.access.canManageBot) {
    return fail("You do not have permission to delete webhooks.", 403);
  }
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!uuidPattern.test(id)) return fail("Invalid webhook identifier.");
  if (isDatabaseMocked()) {
    return fail("Database persistence is not connected yet (mock mode active).", 503);
  }
  try {
    const res = await getDb().query(
      "DELETE FROM guild_webhooks WHERE guild_id=$1 AND id=$2 RETURNING id",
      [guildId, id],
    );
    if (!res.rowCount) return fail("Webhook not found.", 404);
    await recordAuditLog({
      guildId,
      actorId: auth.session.user.id,
      action: "webhook.delete",
      target: id,
    });
    return NextResponse.json({ ok: true });
  } catch {
    return fail("Could not delete webhook.", 500);
  }
}
