import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { callBotApi } from "@/lib/integrations";
import { requireGuildAccess } from "@/lib/require-guild-access";
import { enqueueSyncJob, recordAuditLog } from "@/lib/audit-sync";
import { verifySameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;

  const botSync = await callBotApi<{ commands?: unknown[] }>(`/guilds/${guildId}/commands`);
  if (isDatabaseMocked()) {
    return NextResponse.json(
      {
        commands: botSync.ok && Array.isArray(botSync.data?.commands) ? botSync.data.commands : [],
        integrationState: botSync.state,
        message: botSync.ok ? null : botSync.error,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const res = await getDb().query(
      `SELECT id, name, description, category, usage, required_permission, enabled, restrictions, synced_at
       FROM registered_commands WHERE guild_id=$1 ORDER BY category ASC, name ASC`,
      [guildId],
    );
    return NextResponse.json(
      {
        commands: res.rows,
        integrationState: botSync.state,
        message: botSync.ok ? null : botSync.error,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Could not load command registry." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageGuild && !auth.access.canManageBot) {
    return NextResponse.json({ error: "Insufficient permissions." }, { status: 403 });
  }
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 64) : "";
  const enabled = typeof body.enabled === "boolean" ? body.enabled : true;
  if (!name) return NextResponse.json({ error: "Command name is required." }, { status: 400 });
  if (isDatabaseMocked()) {
    return NextResponse.json({ error: "Database persistence is not connected yet (mock mode active)." }, { status: 503 });
  }
  try {
    const res = await getDb().query(
      `UPDATE registered_commands SET enabled=$3, synced_at=NOW() WHERE guild_id=$1 AND name=$2 RETURNING id`,
      [guildId, name, enabled],
    );
    if (!res.rowCount) return NextResponse.json({ error: "Command not found in registry." }, { status: 404 });
    await enqueueSyncJob({ guildId, resource: "commands", action: "toggle", payload: { name, enabled }, actorId: auth.session.user.id });
    await recordAuditLog({ guildId, actorId: auth.session.user.id, action: "command.toggle", target: name, metadata: { enabled } });
    return NextResponse.json({ ok: true, name, enabled });
  } catch {
    return NextResponse.json({ error: "Could not update command setting." }, { status: 500 });
  }
}
