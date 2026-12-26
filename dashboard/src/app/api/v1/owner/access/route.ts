import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { getEnvOwnerIds } from "@/lib/integration-config";
import { requireOwner } from "@/lib/require-owner";
import { recordAuditLog } from "@/lib/audit-sync";
import { verifySameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const snowflake = /^\d{17,20}$/;
const tables = new Map<string, string>([
  ["admin", "dashboard_administrators"],
  ["bot_management", "bot_management_access"],
  ["hosting", "hosting_access"],
]);

export async function GET() {
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) {
    return NextResponse.json(
      { admins: [], botManagers: [], hostingUsers: [], ownersCount: getEnvOwnerIds().size, maxOwners: 3, databaseMode: "mock" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const db = getDb();
    const [admins, botManagers, hostingUsers, owners] = await Promise.all([
      db.query("SELECT user_id, granted_by, created_at FROM dashboard_administrators ORDER BY created_at DESC"),
      db.query("SELECT user_id, granted_by, created_at FROM bot_management_access ORDER BY created_at DESC"),
      db.query("SELECT user_id, granted_by, created_at FROM hosting_access ORDER BY created_at DESC"),
      db.query("SELECT COUNT(*)::int AS total FROM owner_accounts"),
    ]);
    return NextResponse.json(
      {
        admins: admins.rows,
        botManagers: botManagers.rows,
        hostingUsers: hostingUsers.rows,
        ownersCount: Math.min(3, Math.max(getEnvOwnerIds().size, Number(owners.rows[0]?.total ?? 0))),
        maxOwners: 3,
        databaseMode: "postgres",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Could not load access records." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) return NextResponse.json({ error: "Database persistence is not connected yet." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 }); }
  const role = typeof body.role === "string" ? body.role : "";
  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  if (!snowflake.test(userId)) return NextResponse.json({ error: "Enter a valid Discord user ID." }, { status: 400 });

  const db = getDb();
  if (role === "owner") {
    try {
      const existing = await db.query("SELECT COUNT(*)::int AS total FROM owner_accounts");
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

export async function DELETE(request: Request) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) return NextResponse.json({ error: "Database persistence is not connected yet." }, { status: 503 });
  const url = new URL(request.url);
  const role = url.searchParams.get("role") ?? "";
  const userId = url.searchParams.get("userId") ?? "";
  if (!snowflake.test(userId)) return NextResponse.json({ error: "Invalid Discord user ID." }, { status: 400 });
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
