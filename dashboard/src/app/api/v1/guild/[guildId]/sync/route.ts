import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { callBotApi } from "@/lib/integrations";
import { requireGuildAccess } from "@/lib/require-guild-access";
import { verifySameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) {
    return NextResponse.json({ jobs: [], botState: "not_configured" }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const res = await getDb().query(
      `SELECT id, resource, action, status, attempts, last_error, created_at, synced_at
       FROM sync_jobs WHERE guild_id=$1 ORDER BY created_at DESC LIMIT 30`,
      [guildId],
    );
    const botCheck = await callBotApi(`/guilds/${guildId}/status`);
    return NextResponse.json(
      { jobs: res.rows, botState: botCheck.state },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Could not read sync queue." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (isDatabaseMocked()) {
    return NextResponse.json({ error: "Database persistence is not connected yet." }, { status: 503 });
  }
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const jobId = Number(body.jobId);
  if (!Number.isSafeInteger(jobId) || jobId < 1) {
    return NextResponse.json({ error: "Invalid sync job ID." }, { status: 400 });
  }
  try {
    const db = getDb();
    const jobRes = await db.query<{ id: number; resource: string; action: string; payload: Record<string, unknown> }>(
      "SELECT id, resource, action, payload FROM sync_jobs WHERE guild_id=$1 AND id=$2 LIMIT 1",
      [guildId, jobId],
    );
    if (!jobRes.rowCount) return NextResponse.json({ error: "Sync job not found." }, { status: 404 });
    const job = jobRes.rows[0];
    const delivery = await callBotApi(`/guilds/${guildId}/sync`, {
      method: "POST",
      body: { resource: job.resource, action: job.action, payload: job.payload },
    });
    if (delivery.ok) {
      await db.query(
        "UPDATE sync_jobs SET status='synced', attempts=attempts+1, last_error=NULL, synced_at=NOW() WHERE id=$1",
        [jobId],
      );
      return NextResponse.json({ ok: true, status: "synced" });
    }
    await db.query(
      "UPDATE sync_jobs SET status='failed', attempts=attempts+1, last_error=$2 WHERE id=$1",
      [jobId, delivery.error],
    );
    return NextResponse.json({ ok: false, status: "failed", error: delivery.error }, { status: 503 });
  } catch {
    return NextResponse.json({ error: "Could not retry sync job." }, { status: 500 });
  }
}
