
import { NextResponse } from "next/server";
import {
  createSession,
  getSession,
  refreshDiscordSession,
  sessionNeedsRefresh,
  SESSION_COOKIE,
} from "@/lib/discord-auth";
import { getDiscordBotToken } from "@/lib/integration-config";

export const runtime = "nodejs";

type DiscordGuild = {
  id: string;
  name: string;
  icon: string | null;
  permissions: string;
  owner: boolean;
};

export async function GET() {
  const session = await getSession();

  if (!session) {
    return NextResponse.json(
      { error: "Please sign in with Discord." },
      { status: 401 }
    );
  }

  let activeSession = session;
  let refreshedCookie: string | null = null;

  if (sessionNeedsRefresh(session)) {
    try {
      activeSession = await refreshDiscordSession(session);
      refreshedCookie = await createSession(activeSession);
    } catch {
      return NextResponse.json(
        { error: "Your Discord session expired. Please sign in again." },
        { status: 401 },
      );
    }
  }

  const botToken = getDiscordBotToken();

  if (!botToken) {
    return NextResponse.json(
      { error: "The Chryna bot token is not configured." },
      { status: 503 }
    );
  }

  try {
    const response = await fetch(
      "https://discord.com/api/v10/users/@me/guilds",
      {
        headers: {
          Authorization: `Bearer ${activeSession.accessToken}`,
        },
        cache: "no-store",
      }
    );

    if (!response.ok) {
      return NextResponse.json(
        { error: "Could not retrieve your Discord servers." },
        { status: response.status }
      );
    }

    const guilds = (await response.json()) as DiscordGuild[];
    
const installedIds: string[] = [];
const unknownIds: string[] = [];

for (let i = 0; i < guilds.length; i += 3) {
  const batch = guilds.slice(i, i + 3);

  const results = await Promise.all(
    batch.map(async (guild) => {
      const url = `https://discord.com/api/v10/guilds/${guild.id}`;

      for (let attempt = 0; attempt < 3; attempt++) {
        const check = await fetch(url, {
          headers: {
            Authorization: `Bot ${botToken}`,
          },
          cache: "no-store",
        });

        if (check.ok) return "installed";

        if (check.status === 429 || check.status >= 500) {
          const retryAfter = Number(check.headers.get("Retry-After") || 2);
          await new Promise((resolve) =>
            setTimeout(resolve, Math.min(retryAfter * 1000, 10000))
          );
          continue;
        }

        if (check.status === 403 || check.status === 404) {
          return "not-installed";
        }

        return "unknown";
      }

      return "unknown";
    })
  );

  results.forEach((result, index) => {
    const guildId = batch[index].id;

    if (result === "installed") installedIds.push(guildId);
    if (result === "unknown") unknownIds.push(guildId);
  });
}

    const result = NextResponse.json({
      guilds: guilds.map((guild) => ({
        id: guild.id,
        name: guild.name,
        icon: guild.icon,
        owner: guild.owner,
        permissions: guild.permissions,
        installed: installedIds.includes(guild.id),
        installationStatus: unknownIds.includes(guild.id)
          ? "unknown"
          : "verified",
      })),
    });

    if (refreshedCookie) {
      result.cookies.set(SESSION_COOKIE, refreshedCookie, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
    }

    return result;
  } catch {
    return NextResponse.json(
      { error: "Unable to contact Discord. Please try again." },
      { status: 502 }
    );
  }
}
