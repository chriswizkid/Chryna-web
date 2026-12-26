import { NextResponse } from "next/server";
import { getDiscordBotToken } from "@/lib/integration-config";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };

type DiscordChannel = {
  id: string;
  name: string;
  type: number;
  parent_id?: string | null;
};
type DiscordRole = { id: string; name: string; position: number; managed: boolean; };

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const authorization = await requireGuildAccess(guildId);
  if ("response" in authorization) return authorization.response;

  const token = getDiscordBotToken();
  if (!token) {
    return NextResponse.json({ error: "The Chryna bot token is not configured on the dashboard." }, { status: 503 });
  }

  try {
    const headers = { Authorization: `Bot ${token}` };
    const [channelsResponse, rolesResponse] = await Promise.all([
      fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, { headers, cache: "no-store" }),
      fetch(`https://discord.com/api/v10/guilds/${guildId}/roles`, { headers, cache: "no-store" }),
    ]);
    if (channelsResponse.status === 403 || rolesResponse.status === 403) {
      return NextResponse.json({ error: "Chryna cannot read this server's channels and roles." }, { status: 403 });
    }
    if (!channelsResponse.ok || !rolesResponse.ok) {
      return NextResponse.json({ error: "Could not load this server's channels and roles." }, { status: 502 });
    }

    const channels = await channelsResponse.json() as DiscordChannel[];
    const roles = await rolesResponse.json() as DiscordRole[];
    return NextResponse.json({
      channels: channels
        .filter((channel) => channel.type === 0 || channel.type === 4)
        .map((channel) => ({ id: channel.id, name: channel.name, type: channel.type, parent_id: channel.parent_id ?? null })),
      roles: roles
        .filter((role) => !role.managed && role.name !== "@everyone")
        .sort((a, b) => b.position - a.position)
        .map((role) => ({ id: role.id, name: role.name })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Chryna Dashboard] Ticket resource lookup failed:", error);
    return NextResponse.json({ error: "Could not load server resources. Please retry." }, { status: 502 });
  }
}
