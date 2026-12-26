import { NextResponse } from "next/server";
import { getSession } from "@/lib/discord-auth";
import { isVerifiedGlobalOwner } from "@/lib/require-owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null, isGlobalOwner: false }, {
      headers: { "Cache-Control": "no-store" },
    });
  }

  const isGlobalOwner = await isVerifiedGlobalOwner(session.user.id);
  return NextResponse.json(
    {
      authenticated: true,
      user: {
        id: session.user.id,
        username: session.user.username,
        global_name: session.user.global_name,
        avatar: session.user.avatar,
      },
      isGlobalOwner,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
