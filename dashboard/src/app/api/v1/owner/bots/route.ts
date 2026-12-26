import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { requireOwner } from "@/lib/require-owner";
import { recordAuditLog } from "@/lib/audit-sync";
import { verifySameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const snowflake = /^\d{17,20}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const visibilities = new Set(["public", "private", "internal"]);

export async function GET() {
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) {
    return NextResponse.json({ bots: [], databaseMode: "mock" }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const res = await getDb().query(
      "SELECT id, name, client_id, description, visibility, status, created_at, updated_at FROM registered_bots ORDER BY created_at DESC",
    );
    return NextResponse.json({ bots: res.rows, databaseMode: "postgres" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load registered bots." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) return NextResponse.json({ error: "Database persistence is not connected yet." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 }); }
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 64) : "";
  const clientId = typeof body.clientId === "string" ? body.clientId.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim().slice(0, 240) : "";
  const visibility = typeof body.visibility === "string" && visibilities.has(body.visibility) ? body.visibility : "private";
  if (!name || !snowflake.test(clientId)) {
    return NextResponse.json({ error: "Enter a bot name and valid Discord application client ID." }, { status: 400 });
  }
  try {
    const res = await getDb().query(
      `INSERT INTO registered_bots (name, client_id, description, visibility, status, created_by)
       VALUES ($1,$2,$3,$4,'not_configured',$5) RETURNING id, name, client_id, description, visibility, status, created_at`,
      [name, clientId, description, visibility, auth.session.user.id],
    );
    await recordAuditLog({ actorId: auth.session.user.id, action: "owner.bot.register", target: name });
    return NextResponse.json({ ok: true, bot: res.rows[0] }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not register bot." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) return NextResponse.json({ error: "Database persistence is not connected yet." }, { status: 503 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!uuidPattern.test(id)) return NextResponse.json({ error: "Invalid bot ID." }, { status: 400 });
  try {
    const res = await getDb().query("DELETE FROM registered_bots WHERE id=$1 RETURNING id", [id]);
    if (!res.rowCount) return NextResponse.json({ error: "Bot registration not found." }, { status: 404 });
    await recordAuditLog({ actorId: auth.session.user.id, action: "owner.bot.remove", target: id });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not remove bot." }, { status: 500 });
  }
}
