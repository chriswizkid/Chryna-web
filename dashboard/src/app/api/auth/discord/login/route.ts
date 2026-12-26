
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { isDiscordOAuthConfigured } from "@/lib/integration-config";

export const runtime = "nodejs";

export async function GET() {
  if (!isDiscordOAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          "Discord OAuth is not configured yet. Provide DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DISCORD_REDIRECT_URI, and SESSION_SECRET to enable Discord sign-in.",
      },
      { status: 503 }
    );
  }

  const clientId = process.env.DISCORD_CLIENT_ID!.trim();
  const redirectUri = process.env.DISCORD_REDIRECT_URI!.trim();

  const state = randomBytes(32).toString("hex");

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "identify guilds",
    state,
  });

  const response = NextResponse.redirect(
    `https://discord.com/oauth2/authorize?${params.toString()}`
  );

  response.cookies.set("chryna_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });

  return response;
}
