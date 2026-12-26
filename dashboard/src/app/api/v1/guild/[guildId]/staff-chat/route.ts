import { NextResponse } from "next/server";
import {
  describeDatabaseError,
  describeDatabaseReason,
  getDatabaseMockReason,
  getDb,
  isDatabaseMocked,
} from "@/lib/db";
import { requireGuildAccess } from "@/lib/require-guild-access";
import { recordAuditLog } from "@/lib/audit-sync";
import { checkRateLimit, verifySameOrigin } from "@/lib/security";
import { getIntegrationReadiness } from "@/lib/integration-config";
import {
  DEFAULT_STAFF_CHANNELS,
  ROLE_TIER_ORDER,
  ensureDefaultStaffChannels,
  resolveStaffIdentity,
  sanitizeDisplayText,
  slugifyChannelName,
  type StaffRoleTier,
} from "@/lib/staff-chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ guildId: string }> };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const snowflake = /^\d{17,20}$/;
const allowedCategories = new Set(["general", "incidents", "appeals", "ops", "custom"]);

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;

  const identity = await resolveStaffIdentity(guildId, auth.session.user.id, auth.access);
  if (!identity) return fail("You do not have access to Staff Chat in this server.", 403);

  const readiness = getIntegrationReadiness();
  if (isDatabaseMocked()) {
    const dbReason = getDatabaseMockReason();
    return NextResponse.json(
      {
        databaseMode: "mock",
        databaseReason: describeDatabaseReason(dbReason),
        databaseReasonCode: dbReason,
        botApiConfigured: readiness.botApiConfigured,
        me: {
          id: auth.session.user.id,
          name: auth.session.user.global_name || auth.session.user.username,
          avatar: auth.session.user.avatar,
          ...identity,
        },
        channels: DEFAULT_STAFF_CHANNELS.map((c, idx) => ({
          id: `mock-${idx}`,
          slug: c.slug,
          name: c.name,
          topic: c.topic,
          category: c.category,
          is_default: true,
          is_archived: false,
          unread_count: 0,
          last_message_at: null,
        })),
        roster: [
          {
            user_id: auth.session.user.id,
            display_name: auth.session.user.global_name || auth.session.user.username,
            role_label: identity.roleLabel,
            role_tier: identity.roleTier,
            is_self: true,
            last_seen_at: new Date().toISOString(),
          },
        ],
        settings: {
          relay_enabled: false,
          relay_urgent_only: true,
          relay_channel_id: null,
          relay_webhook_id: null,
          slow_mode_seconds: 0,
          allow_staff_pin: true,
        },
        webhooks: [],
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const db = getDb();
    await ensureDefaultStaffChannels(guildId, auth.session.user.id);

    const [channelsRes, staffRes, authorsRes, settingsRes, hooksRes] = await Promise.all([
      db.query(
        `SELECT
           c.id,
           c.slug,
           c.name,
           c.topic,
           c.category,
           c.is_default,
           c.is_archived,
           c.sort_order,
           (
             SELECT COUNT(*)::int
             FROM staff_chat_messages m
             LEFT JOIN staff_chat_read_state rs
               ON rs.guild_id = c.guild_id AND rs.channel_id = c.id AND rs.user_id = $2
             WHERE m.guild_id = c.guild_id
               AND m.channel_id = c.id
               AND m.deleted_at IS NULL
               AND m.id > COALESCE(rs.last_read_message_id, 0)
               AND m.author_id <> $2
           ) AS unread_count,
           (
             SELECT MAX(m.created_at)
             FROM staff_chat_messages m
             WHERE m.guild_id = c.guild_id AND m.channel_id = c.id AND m.deleted_at IS NULL
           ) AS last_message_at
         FROM staff_chat_channels c
         WHERE c.guild_id = $1 AND c.is_archived = FALSE
         ORDER BY c.sort_order ASC, c.created_at ASC`,
        [guildId, auth.session.user.id],
      ),
      db.query<{
        user_id: string;
        display_name: string | null;
        role_label: string;
        access_level: string;
        updated_at: string;
      }>(
        `SELECT user_id, display_name, role_label, access_level, updated_at
         FROM guild_staff_access
         WHERE guild_id = $1 AND status = 'active'
         ORDER BY updated_at DESC`,
        [guildId],
      ),
      db.query<{
        author_id: string;
        author_name: string;
        author_avatar: string | null;
        author_role: string;
        author_role_tier: StaffRoleTier;
        last_seen_at: string;
      }>(
        `SELECT DISTINCT ON (author_id)
           author_id, author_name, author_avatar, author_role, author_role_tier, created_at AS last_seen_at
         FROM staff_chat_messages
         WHERE guild_id = $1 AND deleted_at IS NULL
         ORDER BY author_id, created_at DESC`,
        [guildId],
      ),
      db.query(
        `SELECT relay_enabled, relay_urgent_only, relay_channel_id, relay_webhook_id, slow_mode_seconds, allow_staff_pin
         FROM staff_chat_settings WHERE guild_id = $1 LIMIT 1`,
        [guildId],
      ),
      db.query(
        `SELECT id, name, masked_url, enabled FROM guild_webhooks WHERE guild_id = $1 AND enabled = TRUE ORDER BY created_at DESC`,
        [guildId],
      ),
    ]);

    const rosterMap = new Map<
      string,
      {
        user_id: string;
        display_name: string;
        avatar: string | null;
        role_label: string;
        role_tier: StaffRoleTier;
        is_self: boolean;
        last_seen_at: string | null;
      }
    >();

    // Always include current signed-in member with their authoritative server role.
    rosterMap.set(auth.session.user.id, {
      user_id: auth.session.user.id,
      display_name: auth.session.user.global_name || auth.session.user.username,
      avatar: auth.session.user.avatar,
      role_label: identity.roleLabel,
      role_tier: identity.roleTier,
      is_self: true,
      last_seen_at: new Date().toISOString(),
    });

    for (const s of staffRes.rows) {
      if (rosterMap.has(s.user_id)) continue;
      const tier: StaffRoleTier =
        s.access_level === "admin"
          ? "admin"
          : s.access_level === "manager"
            ? "manager"
            : s.access_level === "viewer"
              ? "viewer"
              : "staff";
      rosterMap.set(s.user_id, {
        user_id: s.user_id,
        display_name: s.display_name || s.user_id,
        avatar: null,
        role_label: s.role_label || "Staff",
        role_tier: tier,
        is_self: s.user_id === auth.session.user.id,
        last_seen_at: null,
      });
    }

    for (const a of authorsRes.rows) {
      const existing = rosterMap.get(a.author_id);
      if (existing) {
        if (!existing.avatar && a.author_avatar) existing.avatar = a.author_avatar;
        if (!existing.last_seen_at) existing.last_seen_at = a.last_seen_at;
        continue;
      }
      rosterMap.set(a.author_id, {
        user_id: a.author_id,
        display_name: a.author_name,
        avatar: a.author_avatar,
        role_label: a.author_role,
        role_tier: a.author_role_tier,
        is_self: a.author_id === auth.session.user.id,
        last_seen_at: a.last_seen_at,
      });
    }

    const roster = [...rosterMap.values()].sort(
      (a, b) =>
        ROLE_TIER_ORDER[a.role_tier] - ROLE_TIER_ORDER[b.role_tier] ||
        a.display_name.localeCompare(b.display_name),
    );

    return NextResponse.json(
      {
        databaseMode: "postgres",
        botApiConfigured: readiness.botApiConfigured,
        me: {
          id: auth.session.user.id,
          name: auth.session.user.global_name || auth.session.user.username,
          avatar: auth.session.user.avatar,
          ...identity,
        },
        channels: channelsRes.rows,
        roster,
        settings: settingsRes.rows[0] ?? {
          relay_enabled: false,
          relay_urgent_only: true,
          relay_channel_id: null,
          relay_webhook_id: null,
          slow_mode_seconds: 0,
          allow_staff_pin: true,
        },
        webhooks: hooksRes.rows,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[Chryna StaffChat] Bootstrap failed:", err);
    return fail(describeDatabaseError(err, "Could not load Staff Chat."), 500);
  }
}

export async function POST(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;

  const identity = await resolveStaffIdentity(guildId, auth.session.user.id, auth.access);
  if (!identity || !identity.canManageChannels) {
    return fail("Only owners or admins can create Staff Chat channels.", 403);
  }

  const rl = checkRateLimit(`staff-chat-ch:${auth.session.user.id}:${guildId}`, 10, 60_000);
  if (!rl.allowed) return NextResponse.json({ error: "Too many channel requests." }, { status: 429 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid JSON payload.");
  }

  const rawName = typeof body.name === "string" ? body.name : "";
  const slug = slugifyChannelName(rawName);
  const topic = typeof body.topic === "string" ? sanitizeDisplayText(body.topic, 200) : "";
  const category = typeof body.category === "string" && allowedCategories.has(body.category)
    ? body.category
    : "custom";

  if (!slug || slug.length < 2) {
    return fail("Channel name must have at least 2 letters or numbers.");
  }
  if (isDatabaseMocked()) {
    return fail("Database persistence is not connected yet (mock mode active).", 503);
  }

  try {
    const res = await getDb().query(
      `INSERT INTO staff_chat_channels (guild_id, slug, name, topic, category, is_default, sort_order, created_by)
       VALUES ($1, $2, $3, $4, $5, FALSE, 100, $6)
       RETURNING id, slug, name, topic, category, is_default, is_archived, sort_order`,
      [guildId, slug, slug, topic, category, auth.session.user.id],
    );
    await recordAuditLog({
      guildId,
      actorId: auth.session.user.id,
      action: "staff_chat.channel.create",
      target: slug,
    });
    return NextResponse.json({ ok: true, channel: { ...res.rows[0], unread_count: 0 } }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("staff_chat_channels_guild_id_slug_key")) {
      return fail("A Staff Chat channel with that name already exists.", 409);
    }
    return fail("Could not create Staff Chat channel.", 500);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;

  const identity = await resolveStaffIdentity(guildId, auth.session.user.id, auth.access);
  if (!identity || !identity.canManageChannels) {
    return fail("Only owners or admins can update Staff Chat settings.", 403);
  }
  if (isDatabaseMocked()) {
    return fail("Database persistence is not connected yet (mock mode active).", 503);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid JSON payload.");
  }

  const db = getDb();

  if (typeof body.channelId === "string" && uuidPattern.test(body.channelId)) {
    const topic = typeof body.topic === "string" ? sanitizeDisplayText(body.topic, 200) : null;
    const isArchived = typeof body.isArchived === "boolean" ? body.isArchived : null;
    try {
      const updated = await db.query<{
        id: string;
        slug: string;
        name: string;
        topic: string;
        category: string;
        is_default: boolean;
        is_archived: boolean;
      }>(
        `UPDATE staff_chat_channels
         SET topic = COALESCE($3, topic),
             is_archived = CASE WHEN is_default THEN FALSE ELSE COALESCE($4, is_archived) END,
             updated_at = NOW()
         WHERE guild_id = $1 AND id = $2
         RETURNING id, slug, name, topic, category, is_default, is_archived`,
        [guildId, body.channelId, topic, isArchived],
      );
      if (!updated.rowCount) return fail("Channel not found.", 404);
      await recordAuditLog({
        guildId,
        actorId: auth.session.user.id,
        action: isArchived ? "staff_chat.channel.archive" : "staff_chat.channel.update",
        target: updated.rows[0].slug,
      });
      return NextResponse.json({ ok: true, channel: updated.rows[0] });
    } catch {
      return fail("Could not update channel.", 500);
    }
  }

  // Update guild-wide Staff Chat settings (relay, slow mode, pinning rule)
  const relayEnabled = body.relayEnabled === true;
  const relayUrgentOnly = body.relayUrgentOnly !== false;
  const relayChannelId =
    typeof body.relayChannelId === "string" && snowflake.test(body.relayChannelId.trim())
      ? body.relayChannelId.trim()
      : null;
  const relayWebhookId =
    typeof body.relayWebhookId === "string" && uuidPattern.test(body.relayWebhookId.trim())
      ? body.relayWebhookId.trim()
      : null;
  const slowModeSeconds = Math.max(0, Math.min(300, Math.floor(Number(body.slowModeSeconds) || 0)));
  const allowStaffPin = body.allowStaffPin !== false;

  if (relayWebhookId) {
    const check = await db.query(
      "SELECT 1 FROM guild_webhooks WHERE guild_id = $1 AND id = $2 LIMIT 1",
      [guildId, relayWebhookId],
    );
    if (!check.rowCount) return fail("Selected relay webhook does not belong to this server.");
  }

  try {
    const res = await db.query(
      `INSERT INTO staff_chat_settings
         (guild_id, relay_enabled, relay_urgent_only, relay_channel_id, relay_webhook_id, slow_mode_seconds, allow_staff_pin, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (guild_id) DO UPDATE SET
         relay_enabled = EXCLUDED.relay_enabled,
         relay_urgent_only = EXCLUDED.relay_urgent_only,
         relay_channel_id = EXCLUDED.relay_channel_id,
         relay_webhook_id = EXCLUDED.relay_webhook_id,
         slow_mode_seconds = EXCLUDED.slow_mode_seconds,
         allow_staff_pin = EXCLUDED.allow_staff_pin,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()
       RETURNING relay_enabled, relay_urgent_only, relay_channel_id, relay_webhook_id, slow_mode_seconds, allow_staff_pin`,
      [guildId, relayEnabled, relayUrgentOnly, relayChannelId, relayWebhookId, slowModeSeconds, allowStaffPin, auth.session.user.id],
    );
    await recordAuditLog({
      guildId,
      actorId: auth.session.user.id,
      action: "staff_chat.settings.update",
      target: "settings",
      metadata: { relayEnabled, relayUrgentOnly, slowModeSeconds, allowStaffPin },
    });
    return NextResponse.json({ ok: true, settings: res.rows[0] });
  } catch {
    return fail("Could not save Staff Chat settings.", 500);
  }
}
