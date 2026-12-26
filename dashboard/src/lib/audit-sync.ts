import "server-only";
import { getDb, isDatabaseMocked } from "@/lib/db";
import { callBotApi } from "@/lib/integrations";
import { getBotApiConfig } from "@/lib/integration-config";

export async function recordAuditLog(params: {
  guildId?: string | null;
  actorId: string;
  action: string;
  target?: string | null;
  metadata?: Record<string, unknown>;
  severity?: "info" | "warning" | "error";
}) {
  if (isDatabaseMocked()) return;
  try {
    await getDb().query(
      `INSERT INTO dashboard_audit_logs (guild_id, actor_id, action, target, metadata, severity)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
      [
        params.guildId ?? null,
        params.actorId,
        params.action.slice(0, 120),
        params.target ? params.target.slice(0, 120) : null,
        JSON.stringify(params.metadata ?? {}),
        params.severity ?? "info",
      ],
    );
  } catch (err) {
    console.warn("[Chryna Audit] Could not persist audit entry:", err instanceof Error ? err.message : "unknown");
  }
}

export type SyncJobResult = {
  id: string | null;
  status: "synced" | "pending" | "failed" | "not_persisted";
  deliveryNote?: string;
};

/**
 * Records a guild configuration change in `sync_jobs` AND, when CHRYNA_BOT_API_URL +
 * CHRYNA_BOT_API_TOKEN are configured, immediately attempts to push the update to the bot.
 * If the bot is on Wispbyte without a public HTTP URL, the job stays 'pending' so the bot
 * can pull it via GET /api/v1/bot/sync (authenticated with CHRYNA_BOT_API_TOKEN).
 */
export async function enqueueSyncJob(params: {
  guildId: string;
  resource: string;
  action: string;
  payload: Record<string, unknown>;
  actorId: string;
  skipPush?: boolean;
}): Promise<SyncJobResult> {
  if (isDatabaseMocked()) {
    return {
      id: null,
      status: "not_persisted",
      deliveryNote: "Database is not connected (mock mode).",
    };
  }

  let jobId: string | null = null;
  try {
    const db = getDb();
    const res = await db.query<{ id: string }>(
      `INSERT INTO sync_jobs (guild_id, resource, action, payload, status, requested_by)
       VALUES ($1, $2, $3, $4::jsonb, 'pending', $5)
       RETURNING id`,
      [
        params.guildId,
        params.resource.slice(0, 64),
        params.action.slice(0, 64),
        JSON.stringify(params.payload),
        params.actorId,
      ],
    );
    jobId = res.rows[0]?.id ? String(res.rows[0].id) : null;

    if (params.skipPush || !jobId || !getBotApiConfig()) {
      return {
        id: jobId,
        status: "pending",
        deliveryNote: "Queued for Wispbyte bot sync (pull via /api/v1/bot/sync or shared PostgreSQL).",
      };
    }

    const delivery = await callBotApi(`/guilds/${params.guildId}/sync`, {
      method: "POST",
      body: {
        jobId,
        resource: params.resource,
        action: params.action,
        payload: params.payload,
        requestedBy: params.actorId,
      },
    });

    if (delivery.ok) {
      await db.query(
        "UPDATE sync_jobs SET status='synced', attempts=attempts+1, last_error=NULL, synced_at=NOW() WHERE id=$1",
        [Number(jobId)],
      );
      return { id: jobId, status: "synced" };
    }

    await db.query(
      "UPDATE sync_jobs SET status='pending', attempts=attempts+1, last_error=$2 WHERE id=$1",
      [Number(jobId), delivery.error],
    );
    return {
      id: jobId,
      status: "pending",
      deliveryNote: `Saved & queued — push failed: ${delivery.error}`,
    };
  } catch {
    return { id: jobId, status: "not_persisted" };
  }
}
