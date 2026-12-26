import "server-only";
import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { getSession, sessionNeedsRefresh } from "@/lib/discord-auth";
import { getEnvOwnerIds } from "@/lib/integration-config";

export async function isVerifiedGlobalOwner(userId: string): Promise<boolean> {
  if (!/^\d{17,20}$/.test(userId)) return false;
  const envOwners = getEnvOwnerIds();
  if (envOwners.has(userId)) return true;

  if (isDatabaseMocked()) return false;
  try {
    const db = getDb();
    const res = await db.query(
      "SELECT 1 FROM owner_accounts WHERE user_id=$1 LIMIT 1",
      [userId],
    );
    return (res.rowCount ?? 0) > 0;
  } catch {
    return false;
  }
}

export async function requireOwner() {
  const session = await getSession();
  if (!session) {
    return {
      response: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      ),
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
  const owner = await isVerifiedGlobalOwner(session.user.id);
  if (!owner) {
    return {
      response: NextResponse.json(
        { error: "Owner access required." },
        { status: 403 },
      ),
    };
  }
  return { session };
}
