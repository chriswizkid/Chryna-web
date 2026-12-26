import { NextResponse } from "next/server";
import { fetchHostingStatus, triggerHostingPowerAction, callBotApi } from "@/lib/integrations";
import { requireOwner } from "@/lib/require-owner";
import { recordAuditLog } from "@/lib/audit-sync";
import { checkRateLimit, verifySameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  const [hosting, botStatus] = await Promise.all([
    fetchHostingStatus(),
    callBotApi("/status"),
  ]);
  return NextResponse.json(
    { hosting, botConnectionState: botStatus.state, botError: botStatus.ok ? null : botStatus.error },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  const auth = await requireOwner();
  if ("response" in auth) return auth.response;
  const rl = checkRateLimit(`hosting:${auth.session.user.id}`, 10, 60_000);
  if (!rl.allowed) return NextResponse.json({ error: "Rate limit reached." }, { status: 429 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  const action = body.action;
  if (action !== "start" && action !== "stop" && action !== "restart") {
    return NextResponse.json({ error: "Action must be start, stop, or restart." }, { status: 400 });
  }
  const result = await triggerHostingPowerAction(action);
  await recordAuditLog({
    actorId: auth.session.user.id,
    action: `owner.hosting.${action}`,
    target: "wispbyte",
    severity: result.ok ? "info" : "warning",
    metadata: { state: result.state },
  });
  return NextResponse.json(result, { status: result.ok ? 200 : 503 });
}
