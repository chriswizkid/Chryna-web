import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { isConfiguredValue } from "@/lib/integration-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function verifyBotToken(request: Request): { ok: true } | { ok: false; response: NextResponse } {
  const configured = process.env.CHRYNA_BOT_API_TOKEN;
  if (!isConfiguredValue(configured)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "CHRYNA_BOT_API_TOKEN is not configured on the website." },
        { status: 503 },
      ),
    };
  }
  const authHeader = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Missing bearer token." }, { status: 401 }),
    };
  }
  const supplied = Buffer.from(match[1].trim());
  const expected = Buffer.from(configured!.trim());
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Invalid bot API token." }, { status: 403 }),
    };
  }
  return { ok: true };
}

/**
 * Pull endpoint for the Wispbyte Discord bot (works without exposing a public bot port).
 * GET /api/v1/bot/sync?guildId=<optional>&limit=50&includeConfig=true
 */
export async function GET(request: Request) {
  const auth = verifyBotToken(request);
  if (!auth.ok) return auth.response;
  if (isDatabaseMocked()) {
    return NextResponse.json({ error: "DATABASE_URL is not configured." }, { status: 503 });
  }

  const url = new URL(request.url);
  const guildId = url.searchParams.get("guildId")?.trim() ?? "";
  const includeConfig = url.searchParams.get("includeConfig") === "true";
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 50));

  if (guildId && !/^\d{17,20}$/.test(guildId)) {
    return NextResponse.json({ error: "Invalid guildId." }, { status: 400 });
  }

  try {
    const db = getDb();
    const jobsRes = guildId
      ? await db.query(
          `SELECT id::text AS id, guild_id, resource, action, payload, attempts, created_at
           FROM sync_jobs
           WHERE status = 'pending' AND guild_id = $1
           ORDER BY id ASC
           LIMIT $2`,
          [guildId, limit],
        )
      : await db.query(
          `SELECT id::text AS id, guild_id, resource, action, payload, attempts, created_at
           FROM sync_jobs
           WHERE status = 'pending'
           ORDER BY id ASC
           LIMIT $1`,
          [limit],
        );

    let configSnapshot: Record<string, unknown> | null = null;
    if (includeConfig && guildId) {
      const [cfgRes, cmdRes] = await Promise.all([
        db.query("SELECT * FROM guild_configs WHERE guild_id = $1 LIMIT 1", [guildId]),
        db.query("SELECT id, name, description, definition, enabled FROM custom_commands WHERE guild_id = $1 ORDER BY name ASC", [guildId]),
      ]);
      configSnapshot = {
        guildConfig: cfgRes.rows[0] ?? null,
        customCommands: cmdRes.rows,
      };
    }

    return NextResponse.json(
      { ok: true, pendingJobs: jobsRes.rows, configSnapshot },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Could not read sync queue." }, { status: 500 });
  }
}

/**
 * Ack endpoint for the Wispbyte Discord bot after applying a change.
 * POST /api/v1/bot/sync  { jobId, status: "synced" | "failed", error?: string }
 */
export async function POST(request: Request) {
  const auth = verifyBotToken(request);
  if (!auth.ok) return auth.response;
  if (isDatabaseMocked()) {
    return NextResponse.json({ error: "DATABASE_URL is not configured." }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const jobId = Number(body.jobId);
  const status = body.status === "synced" || body.status === "failed" ? body.status : null;
  const errorText = typeof body.error === "string" ? body.error.trim().slice(0, 500) : null;

  if (!Number.isSafeInteger(jobId) || jobId < 1 || !status) {
    return NextResponse.json({ error: "Provide a valid jobId and status ('synced' or 'failed')." }, { status: 400 });
  }

  try {
    const res = await getDb().query(
      `UPDATE sync_jobs
       SET status = $2,
           attempts = attempts + 1,
           last_error = CASE WHEN $2 = 'synced' THEN NULL ELSE $3 END,
           synced_at = CASE WHEN $2 = 'synced' THEN NOW() ELSE synced_at END
       WHERE id = $1
       RETURNING id::text AS id, guild_id, status, synced_at`,
      [jobId, status, errorText],
    );
    if (!res.rowCount) {
      return NextResponse.json({ error: "Sync job not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, job: res.rows[0] });
  } catch {
    return NextResponse.json({ error: "Could not acknowledge sync job." }, { status: 500 });
  }
}
