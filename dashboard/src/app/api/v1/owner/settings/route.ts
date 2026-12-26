import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { requireOwner } from "@/lib/require-owner";
import { recordAuditLog } from "@/lib/audit-sync";
import { verifySameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) {
    return NextResponse.json({ settings: { maintenanceMode: false, allowNewRegistrations: true }, databaseMode: "mock" }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const res = await getDb().query("SELECT setting_key, value FROM platform_settings");
    const map: Record<string, unknown> = {};
    for (const row of res.rows) {
      map[String(row.setting_key)] = row.value;
    }
    return NextResponse.json({ settings: map, databaseMode: "postgres" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load platform settings." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) return NextResponse.json({ error: "Database persistence is not connected yet." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 }); }
  const key = typeof body.key === "string" ? body.key.trim().slice(0, 64) : "";
  if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(key)) return NextResponse.json({ error: "Invalid setting key." }, { status: 400 });
  try {
    await getDb().query(
      `INSERT INTO platform_settings (setting_key, value, updated_by, updated_at)
       VALUES ($1,$2::jsonb,$3,NOW())
       ON CONFLICT (setting_key) DO UPDATE SET value=EXCLUDED.value, updated_by=EXCLUDED.updated_by, updated_at=NOW()`,
      [key, JSON.stringify(body.value ?? {}), auth.session.user.id],
    );
    await recordAuditLog({ actorId: auth.session.user.id, action: "owner.settings.update", target: key });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not save platform setting." }, { status: 500 });
  }
}
