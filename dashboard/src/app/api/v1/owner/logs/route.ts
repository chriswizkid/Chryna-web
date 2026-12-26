import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { requireOwner } from "@/lib/require-owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  const category = new URL(request.url).searchParams.get("category") ?? "all";
  if (isDatabaseMocked()) {
    return NextResponse.json({ logs: [], audit: [], databaseMode: "mock" }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const db = getDb();
    const logsQuery = ["system", "error", "report", "hosting"].includes(category)
      ? db.query("SELECT id, category, level, message, context, created_at FROM system_logs WHERE category=$1 ORDER BY created_at DESC LIMIT 100", [category])
      : db.query("SELECT id, category, level, message, context, created_at FROM system_logs ORDER BY created_at DESC LIMIT 100");
    const [logs, audit] = await Promise.all([
      logsQuery,
      db.query("SELECT id, guild_id, actor_id, action, target, severity, created_at FROM dashboard_audit_logs ORDER BY created_at DESC LIMIT 100"),
    ]);
    return NextResponse.json({ logs: logs.rows, audit: audit.rows, databaseMode: "postgres" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load system logs." }, { status: 500 });
  }
}
