import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ guildId: string; ticketId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { guildId, ticketId } = await params;
  const authorization = await requireGuildAccess(guildId);
  if ("response" in authorization) return authorization.response;
  if (!authorization.access.canManageGuild && !authorization.access.canManageBot) {
    return NextResponse.json({ error: "You do not have permission to access ticket transcripts." }, { status: 403 });
  }
  if (!/^\d{1,18}$/.test(ticketId)) {
    return NextResponse.json({ error: "Invalid ticket reference." }, { status: 400 });
  }

  try {
    const result = await getDb().query(
      `SELECT file_name, content
       FROM ticket_transcripts
       WHERE guild_id=$1 AND ticket_id=$2
         AND created_at >= NOW() - INTERVAL '7 days'
         AND octet_length(content) > 0
       LIMIT 1`,
      [guildId, ticketId],
    );
    const transcript = result.rows[0];
    if (!transcript) {
      return NextResponse.json({ error: "This transcript is unavailable or has expired." }, { status: 404 });
    }
    const safeName = String(transcript.file_name || `ticket-${ticketId}-transcript.txt`)
      .replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 100);
    return new Response(String(transcript.content), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeName}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[Chryna Dashboard] Transcript download failed:", error);
    return NextResponse.json({ error: "Could not retrieve this transcript." }, { status: 500 });
  }
}
