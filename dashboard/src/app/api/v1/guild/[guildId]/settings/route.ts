import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { getIntegrationReadiness } from "@/lib/integration-config";
import { requireGuildAccess } from "@/lib/require-guild-access";
import { enqueueSyncJob, recordAuditLog } from "@/lib/audit-sync";
import { verifySameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  const integrations = getIntegrationReadiness();
  if (isDatabaseMocked()) {
    return NextResponse.json(
      {
        preferences: {},
        notifications: { syncFailures: true, moderationAlerts: true, ticketAlerts: true },
        logging: { retainAuditDays: 30 },
        plan: "free",
        limits: { customCommands: 25, roleManagers: 6, ticketQuestions: 12 },
        integrations,
        syncJobs: [],
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const db = getDb();
    const [extra, entitlement, sync] = await Promise.all([
      db.query("SELECT preferences, notifications, logging FROM guild_settings_extra WHERE guild_id=$1 LIMIT 1", [guildId]),
      db.query("SELECT plan FROM guild_entitlements WHERE guild_id=$1 LIMIT 1", [guildId]),
      db.query("SELECT id, resource, action, status, last_error, created_at, synced_at FROM sync_jobs WHERE guild_id=$1 ORDER BY created_at DESC LIMIT 20", [guildId]),
    ]);
    const plan = entitlement.rows[0]?.plan === "premium" ? "premium" : "free";
    return NextResponse.json(
      {
        preferences: extra.rows[0]?.preferences ?? {},
        notifications: extra.rows[0]?.notifications ?? { syncFailures: true, moderationAlerts: true, ticketAlerts: true },
        logging: extra.rows[0]?.logging ?? { retainAuditDays: 30 },
        plan,
        limits: {
          customCommands: plan === "premium" ? 100 : 25,
          roleManagers: plan === "premium" ? 12 : 6,
          ticketQuestions: 12,
        },
        integrations,
        syncJobs: sync.rows,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Could not load server settings." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageGuild && !auth.access.canManageBot) {
    return NextResponse.json({ error: "Insufficient permissions." }, { status: 403 });
  }
  if (isDatabaseMocked()) {
    return NextResponse.json({ error: "Database persistence is not connected yet (mock mode active)." }, { status: 503 });
  }
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }
  const preferences = body.preferences && typeof body.preferences === "object" && !Array.isArray(body.preferences) ? body.preferences : {};
  const notifications = body.notifications && typeof body.notifications === "object" && !Array.isArray(body.notifications) ? body.notifications : {};
  const logging = body.logging && typeof body.logging === "object" && !Array.isArray(body.logging) ? body.logging : {};
  try {
    await getDb().query(
      `INSERT INTO guild_settings_extra (guild_id, preferences, notifications, logging, updated_by, updated_at)
       VALUES ($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,NOW())
       ON CONFLICT (guild_id) DO UPDATE SET
         preferences=EXCLUDED.preferences, notifications=EXCLUDED.notifications,
         logging=EXCLUDED.logging, updated_by=EXCLUDED.updated_by, updated_at=NOW()`,
      [guildId, JSON.stringify(preferences), JSON.stringify(notifications), JSON.stringify(logging), auth.session.user.id],
    );
    const sync = await enqueueSyncJob({ guildId, resource: "settings", action: "extra.update", payload: { preferences, notifications, logging }, actorId: auth.session.user.id });
    await recordAuditLog({ guildId, actorId: auth.session.user.id, action: "settings.update", target: "extra" });
    return NextResponse.json({ ok: true, syncStatus: sync.status });
  } catch {
    return NextResponse.json({ error: "Could not save settings." }, { status: 500 });
  }
}
