import { NextResponse } from "next/server";
import { requireGuildAccess } from "@/lib/require-guild-access";
import { callBotApi } from "@/lib/integrations";
import { recordAuditLog } from "@/lib/audit-sync";
import { checkRateLimit, verifySameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };
const snowflake = /^\d{17,20}$/;
const actions = new Set(["ban", "unban", "kick", "timeout", "untimeout", "warn", "clear", "purge"]);

export async function POST(request: Request, { params }: Context) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const { guildId } = await params;
  const auth = await requireGuildAccess(guildId);
  if ("response" in auth) return auth.response;
  if (!auth.access.canManageGuild && !auth.access.canManageBot) {
    return NextResponse.json({ error: "Insufficient permissions for moderation actions." }, { status: 403 });
  }
  const rl = checkRateLimit(`mod:${auth.session.user.id}:${guildId}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit reached. Try again shortly." }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action.trim().toLowerCase() : "";
  const targetId = typeof body.targetId === "string" ? body.targetId.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  const durationSeconds = Number(body.durationSeconds ?? 0);
  const amount = Number(body.amount ?? 0);

  if (!actions.has(action)) return NextResponse.json({ error: "Unsupported moderation action." }, { status: 400 });
  if ((action !== "clear" && action !== "purge") && !snowflake.test(targetId)) {
    return NextResponse.json({ error: "Enter a valid target Discord user ID (17–20 digits)." }, { status: 400 });
  }
  if ((action === "clear" || action === "purge") && (!Number.isInteger(amount) || amount < 1 || amount > 100)) {
    return NextResponse.json({ error: "Purge amount must be between 1 and 100 messages." }, { status: 400 });
  }

  const result = await callBotApi(`/guilds/${guildId}/moderation`, {
    method: "POST",
    body: {
      action,
      targetId: targetId || null,
      reason,
      durationSeconds: Number.isFinite(durationSeconds) ? Math.max(0, Math.min(2_419_200, durationSeconds)) : 0,
      amount: Number.isInteger(amount) ? amount : 0,
      moderatorId: auth.session.user.id,
    },
  });

  await recordAuditLog({
    guildId,
    actorId: auth.session.user.id,
    action: `moderation.${action}`,
    target: targetId || "channel",
    severity: result.ok ? "info" : "warning",
    metadata: { reason, state: result.state },
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, state: result.state, error: result.error },
      { status: 503 },
    );
  }

  return NextResponse.json({ ok: true, state: "connected", data: result.data });
}
