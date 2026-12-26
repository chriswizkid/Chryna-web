import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { getDiscordBotToken } from "@/lib/integration-config";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };

const checks = [
  { name: "View Channels", bit: 1024n, reason: "Needed to read server channels and ticket areas." },
  { name: "Send Messages", bit: 2048n, reason: "Needed to reply to members and post ticket messages." },
  { name: "Embed Links", bit: 16384n, reason: "Needed for rich embeds in logs and bot responses." },
  { name: "Read Message History", bit: 65536n, reason: "Needed for context in support and moderation workflows." },
  { name: "Manage Messages", bit: 8192n, reason: "Needed to delete messages caught by AutoMod." },
  { name: "Manage Channels", bit: 16n, reason: "Needed to create and manage ticket channels." },
  { name: "Moderate Members", bit: 1099511627776n, reason: "Needed for configured AutoMod timeouts." },
  { name: "Manage Roles", bit: 268435456n, reason: "Needed for role-based ticket access and role automation." },
];

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const authorization = await requireGuildAccess(guildId);
  if ("response" in authorization) return authorization.response;
  if (!authorization.access.canManageGuild && !authorization.access.canManageBot) {
    return fail("You do not have permission to view server diagnostics.", 403);
  }

  const token = getDiscordBotToken();
  if (!token) return fail("The Chryna bot token is not configured on the dashboard.", 503);

  try {
    const headers = { Authorization: "Bot " + token };
    const meResponse = await fetch("https://discord.com/api/v10/users/@me", { headers, cache: "no-store" });
    if (!meResponse.ok) return fail("Could not identify the Chryna bot account.", 502);
    const me = await meResponse.json() as { id: string; username: string; avatar?: string | null };

    const [guildResponse, memberResponse, channelsResponse, rolesResponse] = await Promise.all([
      fetch("https://discord.com/api/v10/guilds/" + guildId, { headers, cache: "no-store" }),
      fetch("https://discord.com/api/v10/guilds/" + guildId + "/members/" + me.id, { headers, cache: "no-store" }),
      fetch("https://discord.com/api/v10/guilds/" + guildId + "/channels", { headers, cache: "no-store" }),
      fetch("https://discord.com/api/v10/guilds/" + guildId + "/roles", { headers, cache: "no-store" }),
    ]);
    if (guildResponse.status === 404 || memberResponse.status === 404) {
      return NextResponse.json({ connected: false, bot: me, checks: [], summary: { passed: 0, total: checks.length } });
    }
    if (!guildResponse.ok || !memberResponse.ok || !channelsResponse.ok || !rolesResponse.ok) {
      return fail("Discord could not provide complete server diagnostics.", 502);
    }

    const guild = await guildResponse.json() as { name: string; owner_id: string };
    const member = await memberResponse.json() as { roles: string[] };
    const channels = await channelsResponse.json() as Array<{ id: string; type: number }>;
    const roles = await rolesResponse.json() as Array<{ id: string; name: string; position: number; permissions: string }>;
    const permissions = roles
      .filter((role) => role.id === guildId || member.roles.includes(role.id))
      .reduce((value, role) => value | BigInt(role.permissions), 0n);
    const administrator = (permissions & 8n) === 8n;
    const results = checks.map((check) => ({
      name: check.name,
      ok: administrator || (permissions & check.bit) === check.bit,
      reason: check.reason,
    }));
    const rolePositions = member.roles.map((id) => roles.find((role) => role.id === id)?.position ?? 0);
    const highestRole = Math.max(0, ...rolePositions);
    const topManagedRole = roles.filter((role) => member.roles.includes(role.id)).sort((a, b) => b.position - a.position)[0] ?? null;

    const databaseMode = isDatabaseMocked() ? "mock" : "postgres";
    let database = false;
    if (!isDatabaseMocked()) {
      try { await getDb().query("SELECT 1"); database = true; } catch { database = false; }
    }
    const passed = results.filter((item) => item.ok).length;

    return NextResponse.json({
      connected: true,
      bot: { id: me.id, username: me.username, avatar: me.avatar ?? null },
      guild: { name: guild.name, ownerId: guild.owner_id },
      channels: channels.length,
      roles: roles.length,
      highestRole: topManagedRole ? { name: topManagedRole.name, position: highestRole } : null,
      database,
      databaseMode,
      checks: results,
      summary: { passed, total: results.length },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Chryna Dashboard] Server diagnostics failed:", error);
    return fail("Could not complete the server health check.", 500);
  }
}
