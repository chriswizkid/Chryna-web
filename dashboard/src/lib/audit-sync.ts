import "server-only";
import { getDb, isDatabaseMocked } from "@/lib/db";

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

export async function enqueueSyncJob(params: {
  guildId: string;
  resource: string;
  action: string;
  payload: Record<string, unknown>;
  actorId: string;
}): Promise<{ id: string | null; status: "pending" | "not_persisted" }> {
  if (isDatabaseMocked()) {
    return { id: null, status: "not_persisted" };
  }
  try {
    const res = await getDb().query<{ id: string }>(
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
    return { id: res.rows[0]?.id ? String(res.rows[0].id) : null, status: "pending" };
  } catch {
    return { id: null, status: "not_persisted" };
  }
}
