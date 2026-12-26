
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { EncryptJWT, jwtDecrypt } from "jose";
import { isConfiguredValue } from "@/lib/integration-config";

export const SESSION_COOKIE = "chryna_session";

function getKey() {
  const secret = process.env.SESSION_SECRET;
  if (!isConfiguredValue(secret)) throw new Error("SESSION_SECRET is missing.");

  return createHash("sha256").update(secret!.trim()).digest();
}

export type DiscordUser = {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
};


export type DiscordSession = {
  user: DiscordUser;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};

export function sessionNeedsRefresh(session: DiscordSession) {
  return session.expiresAt <= Date.now() + 60_000;
}

export async function refreshDiscordSession(
  session: DiscordSession,
): Promise<DiscordSession> {
  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;

  if (!isConfiguredValue(clientId) || !isConfiguredValue(clientSecret)) {
    throw new Error("Discord OAuth configuration is incomplete.");
  }

  const response = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId!.trim(),
      client_secret: clientSecret!.trim(),
      grant_type: "refresh_token",
      refresh_token: session.refreshToken,
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("Your Discord session expired. Please sign in again.");
  }

  const tokens = (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };

  return {
    ...session,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? session.refreshToken,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
}

export async function createSession(data: DiscordSession) {
  return new EncryptJWT(data)
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .encrypt(getKey());
}

export async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;

  if (!token) return null;

  try {
    const { payload } = await jwtDecrypt(token, getKey());
    return payload as unknown as DiscordSession;
  } catch {
    return null;
  }
}
