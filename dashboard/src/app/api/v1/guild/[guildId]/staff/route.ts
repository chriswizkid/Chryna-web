import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { requireGuildAccess } from "@/lib/require-guild-access";
import { recordAuditLog } from "@/lib/audit-sync";
import { verifySameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };
const snowflake = /^\d{17,20}$/;
const levels = new Set(["admin", "manager", "staff", "viewer"]);
const allowedPerms = new Set([
  "tickets.view",
  "tickets.manage",
  "moderation.view",
  "automod.edit",
  "commands.edit",
  "announcements.manage",
  "analytics.view",
]);

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageGuild && !auth.access.canManageBot) {
    return fail("You do not have permission to view staff access.", 403);
  }
  if (isDatabaseMocked()) {
    return NextResponse.json({ staff: [], history: [], databaseMode: "mock" }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const db = getDb();
    const [staff, history] = await Promise.all([
      db.query(
        `SELECT id, user_id, display_name, role_label, access_level, permissions, status, granted_by, created_at, updated_at
         FROM guild_staff_access WHERE guild_id=$1 ORDER BY updated_at DESC`,
        [guildId],
      ),
      db.query(
        `SELECT id, actor_id, action, target, created_at FROM dashboard_audit_logs
         WHERE guild_id=$1 AND action LIKE 'staff.%' ORDER BY created_at DESC LIMIT 25`,
        [guildId],
      ),
    ]);
    return NextResponse.json({ staff: staff.rows, history: history.rows, databaseMode: "postgres" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return fail("Could not load staff records.", 500);
  }
}

export async function POST(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageGuild && !auth.access.canManageBot) {
    return fail("You do not have permission to grant dashboard access.", 403);
  }
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid request body.");
  }
  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  const displayName = typeof body.displayName === "string" ? body.displayName.trim().slice(0, 64) : "";
  const roleLabel = typeof body.roleLabel === "string" ? body.roleLabel.trim().slice(0, 48) : "Staff";
  const accessLevel = typeof body.accessLevel === "string" && levels.has(body.accessLevel) ? body.accessLevel : "staff";
  const permissions = Array.isArray(body.permissions)
    ? [...new Set(body.permissions.map(String).filter((p) => allowedPerms.has(p)))]
    : [];

  if (!snowflake.test(userId)) return fail("Enter a valid Discord user ID (17–20 digits).");
  if (isDatabaseMocked()) {
    return fail("Database persistence is not connected yet (mock mode active).", 503);
  }
  try {
    const res = await getDb().query(
      `INSERT INTO guild_staff_access (guild_id, user_id, display_name, role_label, access_level, permissions, status, granted_by)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,'active',$7)
       ON CONFLICT (guild_id, user_id) DO UPDATE SET
         display_name=EXCLUDED.display_name, role_label=EXCLUDED.role_label,
         access_level=EXCLUDED.access_level, permissions=EXCLUDED.permissions,
         status='active', granted_by=EXCLUDED.granted_by, updated_at=NOW()
       RETURNING id, user_id, display_name, role_label, access_level, permissions, status, granted_by, updated_at`,
      [guildId, userId, displayName || null, roleLabel || "Staff", accessLevel, JSON.stringify(permissions), auth.session.user.id],
    );
    await recordAuditLog({
      guildId,
      actorId: auth.session.user.id,
      action: "staff.grant",
      target: userId,
      metadata: { accessLevel, permissions },
    });
    return NextResponse.json({ ok: true, member: res.rows[0] }, { status: 201 });
  } catch {
    return fail("Could not save staff access.", 500);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageGuild && !auth.access.canManageBot) {
    return fail("You do not have permission to revoke staff access.", 403);
  }
  const userId = new URL(request.url).searchParams.get("userId") ?? "";
  if (!snowflake.test(userId)) return fail("Invalid Discord user ID.");
  if (isDatabaseMocked()) return fail("Database persistence is not connected yet.", 503);
  try {
    await getDb().query(
      "UPDATE guild_staff_access SET status='revoked', updated_at=NOW() WHERE guild_id=$1 AND user_id=$2",
      [guildId, userId],
    );
    await recordAuditLog({
      guildId,
      actorId: auth.session.user.id,
      action: "staff.revoke",
      target: userId,
    });
    return NextResponse.json({ ok: true });
  } catch {
    return fail("Could not revoke staff access.", 500);
  }
}
