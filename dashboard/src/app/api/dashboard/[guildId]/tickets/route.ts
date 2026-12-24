import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ guildId: string }>;
};

export async function GET(_request: Request, { params }: RouteContext) {
  const { guildId } = await params;
  const authorization = await requireGuildAccess(guildId);
  if ("response" in authorization) return authorization.response;

  try {
    const db = getDb();
    const [panels, types, tickets, transcripts] = await Promise.all([
      db.query(
        `SELECT panel_id, name, mode, panel_channel_id, panel_message_id,
                log_channel_id, title, description, color, enabled, settings,
                transcript_enabled, transcript_channel_mode, transcript_channel_id,
                created_at, updated_at, last_synced_at, sync_error
         FROM ticket_panels
         WHERE guild_id=$1
         ORDER BY created_at DESC`,
        [guildId],
      ),
      db.query(
        `SELECT ticket_type_id, panel_id, type_key, label, description, emoji,
                button_style, category_id, requirements, questions, access_role_ids,
                mention_role_ids, permission_mode, enabled, sort_order, created_at, updated_at
         FROM ticket_types
         WHERE guild_id=$1
         ORDER BY panel_id, sort_order, created_at`,
        [guildId],
      ),
      db.query(
        `SELECT id, ticket_number, channel_id, creator_id, category, status,
                assigned_staff_id, created_at, closed_at, panel_id, ticket_type_id,
                close_reason, closed_by, opener_name
         FROM tickets
         WHERE guild_id=$1
         ORDER BY created_at DESC
         LIMIT 50`,
        [guildId],
      ),
      db.query(
        `SELECT tr.ticket_id, t.ticket_number, tr.channel_id, tr.message_count, tr.created_at, tr.file_name, tr.created_by
         FROM ticket_transcripts tr
         JOIN tickets t ON t.id=tr.ticket_id AND t.guild_id=tr.guild_id
         WHERE tr.guild_id=$1 AND tr.created_at >= NOW() - INTERVAL '7 days' AND octet_length(tr.content) > 0
         ORDER BY tr.created_at DESC
         LIMIT 50`,
        [guildId],
      ),
    ]);

    return NextResponse.json(
      {
        panels: panels.rows,
        types: types.rows,
        tickets: tickets.rows,
        transcripts: transcripts.rows,
        access: {
          canManageGuild: authorization.access.canManageGuild,
          canManageBot: authorization.access.canManageBot,
          canManageHosting: authorization.access.canManageHosting,
          isGlobalOwner: authorization.access.isGlobalOwner,
          isDashboardAdministrator: authorization.access.isDashboardAdministrator,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[Chryna Dashboard] Ticket data query failed:", error);
    return NextResponse.json(
      { error: "Could not load ticket settings. Please try again." },
      { status: 500 },
    );
  }
}
