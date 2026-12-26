import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { requireGuildAccess } from "@/lib/require-guild-access";
import { enqueueSyncJob, recordAuditLog } from "@/lib/audit-sync";
import { verifySameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageGuild && !auth.access.canManageBot) {
    return fail("You do not have permission to view backups.", 403);
  }
  if (isDatabaseMocked()) {
    return NextResponse.json({ backups: [], databaseMode: "mock" }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const res = await getDb().query(
      `SELECT id, label, created_by, created_at FROM config_backups
       WHERE guild_id=$1 ORDER BY created_at DESC LIMIT 25`,
      [guildId],
    );
    return NextResponse.json({ backups: res.rows, databaseMode: "postgres" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return fail("Could not load backups.", 500);
  }
}

export async function POST(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageGuild && !auth.access.canManageBot) {
    return fail("You do not have permission to manage backups.", 403);
  }
  if (isDatabaseMocked()) {
    return fail("Database persistence is not connected yet (mock mode active).", 503);
  }
  let body: Record<string, unknown> = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const db = getDb();
  if (body.action === "restore") {
    const id = typeof body.backupId === "string" ? body.backupId : "";
    if (!uuidPattern.test(id)) return fail("Invalid backup identifier.");
    try {
      const found = await db.query<{ snapshot: Record<string, unknown>; label: string }>(
        "SELECT snapshot, label FROM config_backups WHERE guild_id=$1 AND id=$2 LIMIT 1",
        [guildId, id],
      );
      if (!found.rowCount) return fail("Backup not found.", 404);
      const settings = found.rows[0]?.snapshot?.serverSettings as Record<string, unknown> | null;
      if (settings && typeof settings === "object") {
        await db.query("INSERT INTO guild_configs (guild_id) VALUES ($1) ON CONFLICT (guild_id) DO NOTHING", [guildId]);
        await db.query(
          `UPDATE guild_configs SET prefix=COALESCE($2, prefix), modules=COALESCE($3::jsonb, modules),
           welcome=COALESCE($4::jsonb, welcome), goodbye=COALESCE($5::jsonb, goodbye),
           audit_logs=COALESCE($6::jsonb, audit_logs), automod=COALESCE($7::jsonb, automod),
           updated_at=NOW() WHERE guild_id=$1`,
          [
            guildId,
            typeof settings.prefix === "string" ? settings.prefix : null,
            settings.modules ? JSON.stringify(settings.modules) : null,
            settings.welcome ? JSON.stringify(settings.welcome) : null,
            settings.goodbye ? JSON.stringify(settings.goodbye) : null,
            settings.audit_logs ? JSON.stringify(settings.audit_logs) : null,
            settings.automod ? JSON.stringify(settings.automod) : null,
          ],
        );
      }
      await enqueueSyncJob({ guildId, resource: "backup", action: "restore", payload: { backupId: id }, actorId: auth.session.user.id });
      await recordAuditLog({ guildId, actorId: auth.session.user.id, action: "backup.restore", target: found.rows[0]?.label ?? id });
      return NextResponse.json({ ok: true, message: "Configuration restored and queued for bot synchronization." });
    } catch {
      return fail("Could not restore configuration backup.", 500);
    }
  }

  const label = typeof body.label === "string" && body.label.trim()
    ? body.label.trim().slice(0, 80)
    : `Snapshot ${new Date().toISOString().slice(0, 10)}`;

  try {
    const [config, panels, customCommands] = await Promise.all([
      db.query(
        "SELECT prefix, modules, welcome, goodbye, invite_tracking, audit_logs, automod, role_automation, role_manager_ids FROM guild_configs WHERE guild_id=$1 LIMIT 1",
        [guildId],
      ),
      db.query(
        "SELECT name, mode, panel_channel_id, log_channel_id, title, description, color, enabled, settings FROM ticket_panels WHERE guild_id=$1",
        [guildId],
      ),
      db.query(
        "SELECT name, description, definition, enabled FROM custom_commands WHERE guild_id=$1",
        [guildId],
      ),
    ]);
    const snapshot = {
      product: "Chryna",
      formatVersion: 2,
      exportedAt: new Date().toISOString(),
      serverSettings: config.rows[0] ?? null,
      ticketPanels: panels.rows,
      customCommands: customCommands.rows,
    };
    const res = await db.query(
      `INSERT INTO config_backups (guild_id, label, snapshot, created_by)
       VALUES ($1,$2,$3::jsonb,$4) RETURNING id, label, created_by, created_at`,
      [guildId, label, JSON.stringify(snapshot), auth.session.user.id],
    );
    await recordAuditLog({ guildId, actorId: auth.session.user.id, action: "backup.create", target: label });
    return NextResponse.json({ ok: true, backup: res.rows[0] }, { status: 201 });
  } catch {
    return fail("Could not create backup snapshot.", 500);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return fail("Cross-origin request rejected.", 403);
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageGuild && !auth.access.canManageBot) {
    return fail("You do not have permission to delete backups.", 403);
  }
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!uuidPattern.test(id)) return fail("Invalid backup ID.");
  if (isDatabaseMocked()) return fail("Database persistence is not connected yet.", 503);
  try {
    const res = await getDb().query(
      "DELETE FROM config_backups WHERE guild_id=$1 AND id=$2 RETURNING id",
      [guildId, id],
    );
    if (!res.rowCount) return fail("Backup not found.", 404);
    await recordAuditLog({ guildId, actorId: auth.session.user.id, action: "backup.delete", target: id });
    return NextResponse.json({ ok: true });
  } catch {
    return fail("Could not delete backup.", 500);
  }
}
