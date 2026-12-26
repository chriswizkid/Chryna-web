import { NextResponse } from "next/server";
import {
  describeDatabaseError,
  describeDatabaseReason,
  getDatabaseMockReason,
  getDb,
  isDatabaseMocked,
} from "@/lib/db";
import { getEnvOwnerIds } from "@/lib/integration-config";
import { requireOwner } from "@/lib/require-owner";
import { recordAuditLog } from "@/lib/audit-sync";
import { verifySameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const snowflake = /^\d{17,20}$/;
const allowedTiers = new Set(["owner", "admin", "manager", "staff", "viewer"]);
const tables = new Map<string, string>([
  ["admin", "dashboard_administrators"],
  ["bot_management", "bot_management_access"],
  ["hosting", "hosting_access"],
]);

async function safeRows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  try {
    const res = await getDb().query(sql, params);
    return res.rows as T[];
  } catch {
    return [];
  }
}

async function safeRowsChecked<T>(sql: string, params: unknown[] = []): Promise<{ rows: T[]; ok: boolean; error?: string }> {
  try {
    const res = await getDb().query(sql, params);
    return { rows: res.rows as T[], ok: true };
  } catch (err) {
    return { rows: [], ok: false, error: describeDatabaseError(err, "Table unavailable.") };
  }
}

export async function GET() {
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) {
    const dbReason = getDatabaseMockReason();
    return NextResponse.json(
      {
        admins: [],
        botManagers: [],
        hostingUsers: [],
        staffPermissions: [],
        staffPermissionsReady: false,
        ownersCount: getEnvOwnerIds().size,
        maxOwners: 3,
        databaseMode: "mock",
        databaseReason: describeDatabaseReason(dbReason),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const [admins, botManagers, hostingUsers, staffPermRes, owners] = await Promise.all([
      safeRows("SELECT user_id, granted_by, created_at FROM dashboard_administrators ORDER BY created_at DESC"),
      safeRows("SELECT user_id, granted_by, created_at FROM bot_management_access ORDER BY created_at DESC"),
      safeRows("SELECT user_id, granted_by, created_at FROM hosting_access ORDER BY created_at DESC"),
      safeRowsChecked(
        `SELECT user_id, display_name, role_label, role_tier, can_staff_chat, can_announcements, can_manage_bot, can_manage_hosting, granted_by, created_at, updated_at
         FROM website_staff_permissions ORDER BY updated_at DESC`,
      ),
      safeRows<{ total: number }>("SELECT COUNT(*)::int AS total FROM owner_accounts"),
    ]);
    return NextResponse.json(
      {
        admins,
        botManagers,
        hostingUsers,
        staffPermissions: staffPermRes.rows,
        staffPermissionsReady: staffPermRes.ok,
        staffPermissionsError: staffPermRes.ok ? null : staffPermRes.error,
        ownersCount: Math.min(3, Math.max(getEnvOwnerIds().size, Number(owners[0]?.total ?? 0))),
        maxOwners: 3,
        databaseMode: "postgres",
        databaseReason: null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json({ error: describeDatabaseError(err, "Could not load access records.") }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) return NextResponse.json({ error: "Database persistence is not connected yet." }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const role = typeof body.role === "string" ? body.role : "";
  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  if (!snowflake.test(userId)) {
    return NextResponse.json({ error: "Enter a valid Discord user ID (17–20 digits)." }, { status: 400 });
  }

  const db = getDb();

  if (role === "website_staff") {
    const displayName = typeof body.displayName === "string" ? body.displayName.trim().slice(0, 64) : "";
    const roleLabel = typeof body.roleLabel === "string" ? body.roleLabel.trim().slice(0, 32) : "Staff";
    const roleTier = typeof body.roleTier === "string" && allowedTiers.has(body.roleTier) ? body.roleTier : "staff";
    const canStaffChat = body.canStaffChat === true;
    const canAnnouncements = body.canAnnouncements === true;
    const canManageBot = body.canManageBot === true;
    const canManageHosting = body.canManageHosting === true;

    try {
      const res = await db.query(
        `INSERT INTO website_staff_permissions
           (user_id, display_name, role_label, role_tier, can_staff_chat, can_announcements, can_manage_bot, can_manage_hosting, granted_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           display_name = EXCLUDED.display_name,
           role_label = EXCLUDED.role_label,
           role_tier = EXCLUDED.role_tier,
           can_staff_chat = EXCLUDED.can_staff_chat,
           can_announcements = EXCLUDED.can_announcements,
           can_manage_bot = EXCLUDED.can_manage_bot,
           can_manage_hosting = EXCLUDED.can_manage_hosting,
           granted_by = EXCLUDED.granted_by,
           updated_at = NOW()
         RETURNING user_id, display_name, role_label, role_tier, can_staff_chat, can_announcements, can_manage_bot, can_manage_hosting, updated_at`,
        [
          userId,
          displayName || null,
          roleLabel || "Staff",
          roleTier,
          canStaffChat,
          canAnnouncements,
          canManageBot,
          canManageHosting,
          auth.session.user.id,
        ],
      );
      await recordAuditLog({
        actorId: auth.session.user.id,
        action: "owner.website_staff.upsert",
        target: userId,
        metadata: { roleLabel, roleTier, canStaffChat, canAnnouncements, canManageBot, canManageHosting },
      });
      return NextResponse.json({ ok: true, member: res.rows[0] }, { status: 201 });
    } catch (err) {
      return NextResponse.json(
        { error: describeDatabaseError(err, "Could not save website staff permissions.") },
        { status: 500 },
      );
    }
  }

  if (role === "owner") {
    try {
      const existing = await db.query<{ total: number }>("SELECT COUNT(*)::int AS total FROM owner_accounts");
      const currentTotal = Math.max(getEnvOwnerIds().size, Number(existing.rows[0]?.total ?? 0));
      if (currentTotal >= 3) {
        return NextResponse.json({ error: "CHRYNA enforces a strict maximum of 3 owner accounts." }, { status: 409 });
      }
      await db.query(
        "INSERT INTO owner_accounts (user_id, added_by) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING",
        [userId, auth.session.user.id],
      );
      await recordAuditLog({ actorId: auth.session.user.id, action: "owner.grant", target: "owner_account" });
      return NextResponse.json({ ok: true });
    } catch {
      return NextResponse.json({ error: "Could not update owner accounts." }, { status: 500 });
    }
  }

  const table = tables.get(role);
  if (!table) return NextResponse.json({ error: "Invalid access role." }, { status: 400 });
  try {
    await db.query(
      `INSERT INTO ${table} (user_id, granted_by) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING`,
      [userId, auth.session.user.id],
    );
    await recordAuditLog({ actorId: auth.session.user.id, action: `owner.access.grant.${role}`, target: userId });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not grant access." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) return NextResponse.json({ error: "Database persistence is not connected yet." }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  if (!snowflake.test(userId)) {
    return NextResponse.json({ error: "Enter a valid Discord user ID." }, { status: 400 });
  }

  const displayName = typeof body.displayName === "string" ? body.displayName.trim().slice(0, 64) : null;
  const roleLabel = typeof body.roleLabel === "string" && body.roleLabel.trim() ? body.roleLabel.trim().slice(0, 32) : null;
  const roleTier = typeof body.roleTier === "string" && allowedTiers.has(body.roleTier) ? body.roleTier : null;
  const canStaffChat = typeof body.canStaffChat === "boolean" ? body.canStaffChat : null;
  const canAnnouncements = typeof body.canAnnouncements === "boolean" ? body.canAnnouncements : null;
  const canManageBot = typeof body.canManageBot === "boolean" ? body.canManageBot : null;
  const canManageHosting = typeof body.canManageHosting === "boolean" ? body.canManageHosting : null;

  try {
    const res = await getDb().query(
      `UPDATE website_staff_permissions
       SET display_name = COALESCE($2, display_name),
           role_label = COALESCE($3, role_label),
           role_tier = COALESCE($4, role_tier),
           can_staff_chat = COALESCE($5, can_staff_chat),
           can_announcements = COALESCE($6, can_announcements),
           can_manage_bot = COALESCE($7, can_manage_bot),
           can_manage_hosting = COALESCE($8, can_manage_hosting),
           updated_at = NOW()
       WHERE user_id = $1
       RETURNING user_id, display_name, role_label, role_tier, can_staff_chat, can_announcements, can_manage_bot, can_manage_hosting, updated_at`,
      [userId, displayName, roleLabel, roleTier, canStaffChat, canAnnouncements, canManageBot, canManageHosting],
    );
    if (!res.rowCount) {
      return NextResponse.json({ error: "Staff member record not found." }, { status: 404 });
    }
    await recordAuditLog({
      actorId: auth.session.user.id,
      action: "owner.website_staff.update",
      target: userId,
    });
    return NextResponse.json({ ok: true, member: res.rows[0] });
  } catch {
    return NextResponse.json({ error: "Could not update website staff permissions." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) return NextResponse.json({ error: "Database persistence is not connected yet." }, { status: 503 });
  const url = new URL(request.url);
  const role = url.searchParams.get("role") ?? "";
  const userId = url.searchParams.get("userId") ?? "";
  if (!snowflake.test(userId)) return NextResponse.json({ error: "Invalid Discord user ID." }, { status: 400 });

  if (role === "website_staff") {
    try {
      await getDb().query("DELETE FROM website_staff_permissions WHERE user_id=$1", [userId]);
      await recordAuditLog({ actorId: auth.session.user.id, action: "owner.website_staff.revoke", target: userId });
      return NextResponse.json({ ok: true });
    } catch {
      return NextResponse.json({ error: "Could not revoke website staff permissions." }, { status: 500 });
    }
  }

  const table = tables.get(role);
  if (!table) return NextResponse.json({ error: "Invalid access role." }, { status: 400 });
  try {
    await getDb().query(`DELETE FROM ${table} WHERE user_id=$1`, [userId]);
    await recordAuditLog({ actorId: auth.session.user.id, action: `owner.access.revoke.${role}`, target: userId });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not revoke access." }, { status: 500 });
  }
}
