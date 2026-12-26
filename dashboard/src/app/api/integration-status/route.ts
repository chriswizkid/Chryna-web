import { NextResponse } from "next/server";
import { getIntegrationReadiness } from "@/lib/integration-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getIntegrationReadiness(), {
    headers: { "Cache-Control": "no-store" },
  });
}
