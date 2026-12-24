import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const authorization = await requireGuildAccess(guildId);
  if ("response" in authorization) return authorization.response;
  if (!authorization.access.canManageGuild && !authorization.access.canManageBot) {
    return NextResponse.json({ error: "You do not have permission to export this server's configuration." }, { status: 403 });
  }

  try {
    const db = getDb();
    const [config, panels, customCommands, types] = await Promise.all([
      db.query(
        "SELECT prefix,modules,welcome,goodbye,invite_tracking,audit_logs,automod,role_automation,role_manager_ids FROM guild_configs WHERE guild_id=$1 LIMIT 1",
        [guildId],
      ),
      db.query(
        "SELECT name,mode,panel_channel_id,log_channel_id,title,description,color,enabled,settings FROM ticket_panels WHERE guild_id=$1 ORDER BY created_at ASC",
        [guildId],
      ),
      db.query(
        "SELECT name,description,definition,enabled,run_count,last_run_at FROM custom_commands WHERE guild_id=$1 ORDER BY created_at ASC",
        [guildId],
      ),
      db.query(
        `SELECT p.name AS panel_name,t.type_key,t.label,t.description,t.emoji,t.button_style,
                t.category_id,t.requirements,t.questions,t.access_role_ids,t.mention_role_ids,
                t.permission_mode,t.enabled,t.sort_order
         FROM ticket_types t JOIN ticket_panels p ON p.panel_id=t.panel_id
         WHERE t.guild_id=$1 ORDER BY p.created_at ASC,t.sort_order ASC`,
        [guildId],
      ),
    ]);

    const backup = {
      product: "Chryna",
      formatVersion: 2,
      exportedAt: new Date().toISOString(),
      guildId,
      note: "Configuration backup only. Active tickets, transcript contents, credentials and Discord message IDs are intentionally excluded.",
      serverSettings: config.rows[0] ?? null,
      ticketPanels: panels.rows,
      ticketTypes: types.rows,
      customCommands: customCommands.rows,
    };
    const filename = "chryna-backup-" + guildId + "-" + new Date().toISOString().slice(0, 10) + ".json";
    return new NextResponse(JSON.stringify(backup, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[Chryna Dashboard] Configuration backup failed:", error);
    return NextResponse.json({ error: "Could not export this server's configuration." }, { status: 500 });
  }
}
