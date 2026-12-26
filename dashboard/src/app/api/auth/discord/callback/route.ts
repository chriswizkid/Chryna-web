
import { NextRequest, NextResponse } from "next/server";
import {
  createSession,
  SESSION_COOKIE,
  type DiscordUser,
} from "@/lib/discord-auth";
import { isDiscordOAuthConfigured } from "@/lib/integration-config";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const savedState = request.cookies.get("chryna_oauth_state")?.value;

  if (!code || !state || !savedState || state !== savedState) {
    return NextResponse.json(
      { error: "Invalid or expired Discord login request." },
      { status: 400 }
    );
  }

  if (!isDiscordOAuthConfigured()) {
    return NextResponse.json(
      { error: "Discord OAuth configuration is incomplete." },
      { status: 503 }
    );
  }

  const clientId = process.env.DISCORD_CLIENT_ID!.trim();
  const clientSecret = process.env.DISCORD_CLIENT_SECRET!.trim();
  const redirectUri = process.env.DISCORD_REDIRECT_URI!.trim();

  try {
    const tokenResponse = await fetch(
      "https://discord.com/api/v10/oauth2/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: "authorization_code",
          code,
          redirect_uri: redirectUri,
        }),
        cache: "no-store",
      }
    );

    if (!tokenResponse.ok) {
      return NextResponse.json(
        { error: "Discord token exchange failed." },
        { status: 401 }
      );
    }

    const tokens = await tokenResponse.json();

    const userResponse = await fetch(
      "https://discord.com/api/v10/users/@me",
      {
        headers: {
          Authorization: `Bearer ${tokens.access_token}`,
        },
        cache: "no-store",
      }
    );

    if (!userResponse.ok) {
      return NextResponse.json(
        { error: "Could not retrieve your Discord account." },
        { status: 401 }
      );
    }

    const user = (await userResponse.json()) as DiscordUser;

    const session = await createSession({
      user,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: Date.now() + tokens.expires_in * 1000,
    });

    const response = NextResponse.redirect(
      new URL("/servers", request.url)
    );

    response.cookies.set(SESSION_COOKIE, session, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    response.cookies.delete("chryna_oauth_state");

    return response;
  } catch {
    return NextResponse.json(
      { error: "Something went wrong during Discord login." },
      { status: 500 }
    );
  }
}
