import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { getEnvOwnerIds, getIntegrationReadiness } from "@/lib/integration-config";
import { fetchHostingStatus, callBotApi } from "@/lib/integrations";
import { requireOwner } from "@/lib/require-owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;

  const integrations = getIntegrationReadiness();
  const [hosting, botStatus] = await Promise.all([
    fetchHostingStatus(),
    callBotApi("/status"),
  ]);

  let ownerCount = getEnvOwnerIds().size;
  let adminCount = 0;
  let botCount = 0;
  let hostingAccessCount = 0;

  if (!isDatabaseMocked()) {
    try {
      const db = getDb();
      const [oRes, aRes, bRes, hRes] = await Promise.all([
        db.query("SELECT COUNT(*)::int AS total FROM owner_accounts"),
        db.query("SELECT COUNT(*)::int AS total FROM dashboard_administrators"),
        db.query("SELECT COUNT(*)::int AS total FROM registered_bots"),
        db.query("SELECT COUNT(*)::int AS total FROM hosting_access"),
      ]);
      ownerCount = Math.min(3, Math.max(ownerCount, Number(oRes.rows[0]?.total ?? 0)));
      adminCount = Number(aRes.rows[0]?.total ?? 0);
      botCount = Number(bRes.rows[0]?.total ?? 0);
      hostingAccessCount = Number(hRes.rows[0]?.total ?? 0);
    } catch {
      // Fallback safely to counts derived from server config
    }
  }

  return NextResponse.json(
    {
      counts: {
        ownersConfigured: ownerCount,
        maxOwners: 3,
        websiteAdmins: adminCount,
        registeredBots: botCount,
        hostingAccessUsers: hostingAccessCount,
      },
      hosting,
      botConnectionState: botStatus.state,
      integrations,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
