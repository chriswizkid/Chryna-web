import { NextRequest, NextResponse } from "next/server";
import {
  createSession,
  getSession,
  refreshDiscordSession,
  SESSION_COOKIE,
} from "@/lib/discord-auth";

export const runtime = "nodejs";

function safeReturnTo(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/servers";
  }
  return value;
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.redirect(new URL("/api/auth/discord/login", request.url));
  }

  const returnTo = safeReturnTo(request.nextUrl.searchParams.get("returnTo"));

  try {
    const freshSession =
      session.expiresAt > Date.now() + 60_000
        ? session
        : await refreshDiscordSession(session);
    const encryptedSession = await createSession(freshSession);
    const response = NextResponse.redirect(new URL(returnTo, request.url));

    response.cookies.set(SESSION_COOKIE, encryptedSession, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch {
    const response = NextResponse.redirect(
      new URL("/api/auth/discord/login", request.url),
    );
    response.cookies.set(SESSION_COOKIE, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  }
}
