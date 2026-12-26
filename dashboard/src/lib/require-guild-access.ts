import { NextResponse } from "next/server";
import { getSession, sessionNeedsRefresh } from "@/lib/discord-auth";
import { GuildAccessError, resolveDashboardGuildAccess } from "@/lib/discord-permissions";

export async function requireGuildAccess(guildId: string) {
  if (!/^\d{17,20}$/.test(guildId)) {
    return {
      response: NextResponse.json({ error: "Invalid server ID." }, { status: 400 }),
    };
  }

  const session = await getSession();
  if (!session) {
    return {
      response: NextResponse.json({ error: "Please sign in with Discord." }, { status: 401 }),
    };
  }

  if (sessionNeedsRefresh(session)) {
    return {
      response: NextResponse.json(
        { error: "Your Discord session needs refreshing.", code: "SESSION_REFRESH_REQUIRED" },
        { status: 401 },
      ),
    };
  }

  try {
    const result = await resolveDashboardGuildAccess(
      session.user,
      session.accessToken,
      guildId,
    );

    if (result.status === "forbidden") {
      return {
        response: NextResponse.json({ error: "You do not have access to manage this server." }, { status: 403 }),
      };
    }

    if (result.status === "not-installed") {
      return {
        response: NextResponse.json({ error: "Chryna is not installed in this server." }, { status: 409 }),
      };
    }

    return { session, access: result.access };
  } catch (error) {
    if (error instanceof GuildAccessError) {
      return {
        response: NextResponse.json({ error: error.message }, { status: error.status }),
      };
    }
    const detail = error instanceof Error ? error.message : "Unknown error";
    console.error("[Chryna Dashboard] Guild access check failed:", detail);
    return {
      response: NextResponse.json(
        { error: `Unable to verify server access: ${detail}` },
        { status: 502 },
      ),
    };
  }
}
