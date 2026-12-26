import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { enqueueSyncJob, recordAuditLog } from "@/lib/audit-sync";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };
const keys = [
  "general", "fun_social", "moderation", "member_management", "utility",
  "server_information", "server_management", "server_settings", "tickets",
] as const;

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
async function authorise(guildId: string) {
  const result = await requireGuildAccess(guildId);
  if ("response" in result) return { response: result.response };
  if (!result.access.canManageGuild && !result.access.canManageBot) {
    return { response: fail("You do not have permission to change bot features.", 403) };
  }
  return { access: result.access, userId: result.session.user.id };
}

export async function GET(_request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await authorise(guildId);
  if ("response" in auth) return auth.response;
  try {
    const result = await getDb().query("SELECT modules FROM guild_configs WHERE guild_id=$1 LIMIT 1", [guildId]);
    return NextResponse.json({ modules: result.rows[0]?.modules ?? {} }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Chryna Dashboard] Feature settings read failed:", error);
    return fail("Could not load feature settings.", 500);
  }
}

export async function POST(request: Request, { params }: Context) {
  const { guildId } = await params;
  const auth = await authorise(guildId);
  if ("response" in auth) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return fail("Invalid request body."); }
  if (!body.modules || typeof body.modules !== "object" || Array.isArray(body.modules)) {
    return fail("Invalid feature settings.");
  }
  const input = body.modules as Record<string, unknown>;
  const updates: Record<string, boolean> = {};
  for (const key of keys) {
    if (Object.hasOwn(input, key)) {
      if (typeof input[key] !== "boolean") return fail("Feature values must be enabled or disabled.");
      updates[key] = input[key] as boolean;
    }
  }
  if (!Object.keys(updates).length) return fail("No feature changes were supplied.");

  try {
    const db = getDb();
    await db.query("INSERT INTO guild_configs (guild_id) VALUES ($1) ON CONFLICT (guild_id) DO NOTHING", [guildId]);
    const result = await db.query(
      "UPDATE guild_configs SET modules=COALESCE(modules,'{}'::jsonb) || $2::jsonb,updated_at=NOW() WHERE guild_id=$1 RETURNING modules",
      [guildId, JSON.stringify(updates)],
    );
    const modules = result.rows[0]?.modules ?? updates;
    const sync = await enqueueSyncJob({ guildId, resource: "features", action: "modules.update", payload: { modules: updates }, actorId: auth.userId });
    await recordAuditLog({ guildId, actorId: auth.userId, action: "features.update", target: Object.keys(updates).join(",") });
    return NextResponse.json({ ok: true, modules, syncStatus: sync.status });
  } catch (error) {
    console.error("[Chryna Dashboard] Feature settings write failed:", error);
    return fail("Could not save feature settings.", 500);
  }
}
