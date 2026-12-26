import "server-only";
import { getBotApiConfig, getHostingConfig } from "@/lib/integration-config";

export type IntegrationState =
  | "connected"
  | "disconnected"
  | "pending_sync"
  | "sync_failed"
  | "not_configured";

export type BotApiResult<T> =
  | { ok: true; state: "connected"; data: T }
  | { ok: false; state: "not_configured" | "disconnected"; error: string };

/**
 * Modular contract for communicating with the external Chryna Discord bot API
 * once CHRYNA_BOT_API_URL and CHRYNA_BOT_API_TOKEN are provided.
 * Never fabricates successful Discord actions when unavailable.
 */
export async function callBotApi<T = Record<string, unknown>>(
  path: string,
  options: { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown } = {},
): Promise<BotApiResult<T>> {
  const cfg = getBotApiConfig();
  if (!cfg) {
    return {
      ok: false,
      state: "not_configured",
      error: "Bot integration API is not configured. Set CHRYNA_BOT_API_URL and CHRYNA_BOT_API_TOKEN to connect.",
    };
  }

  const safePath = path.startsWith("/") ? path : `/${path}`;
  try {
    const response = await fetch(`${cfg.baseUrl}${safePath}`, {
      method: options.method ?? "GET",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });

    if (!response.ok) {
      return {
        ok: false,
        state: "disconnected",
        error: `Bot integration API returned status ${response.status}.`,
      };
    }

    const data = (await response.json()) as T;
    return { ok: true, state: "connected", data };
  } catch {
    return {
      ok: false,
      state: "disconnected",
      error: "Could not reach the configured bot integration API.",
    };
  }
}

export type HostingStatusResult = {
  configured: boolean;
  provider: "wispbyte";
  webHost: "cloudflare";
  state: IntegrationState;
  serverId: string | null;
  hostingStatus: "running" | "stopped" | "unknown" | "disconnected";
  lastDeployment: string | null;
  message: string;
};

/**
 * Optional server-side bot hosting status & power control adapter (bot runs on Wispbyte;
 * website runs on Cloudflare). Uses no hardcoded third-party endpoint — stays safely
 * disconnected until HOSTING_API_URL, HOSTING_API_KEY, and HOSTING_SERVER_ID are configured.
 */
export async function fetchHostingStatus(): Promise<HostingStatusResult> {
  const cfg = getHostingConfig();
  if (!cfg) {
    return {
      configured: false,
      provider: "wispbyte",
      webHost: "cloudflare",
      state: "not_configured",
      serverId: null,
      hostingStatus: "disconnected",
      lastDeployment: null,
      message: "Bot is hosted on Wispbyte (manage directly in the Wispbyte panel, or set HOSTING_API_URL, HOSTING_API_KEY, and HOSTING_SERVER_ID for remote controls).",
    };
  }

  try {
    const response = await fetch(`${cfg.baseUrl}/servers/${encodeURIComponent(cfg.serverId)}`, {
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });

    if (!response.ok) {
      return {
        configured: true,
        provider: "wispbyte",
        webHost: "cloudflare",
        state: "disconnected",
        serverId: cfg.serverId,
        hostingStatus: "unknown",
        lastDeployment: null,
        message: `Hosting API returned HTTP ${response.status}. Verify HOSTING_API_URL and credentials.`,
      };
    }

    const data = (await response.json()) as Record<string, unknown>;
    const rawStatus = String(data.status ?? data.state ?? "unknown").toLowerCase();
    const hostingStatus =
      rawStatus.includes("run") || rawStatus.includes("online") || rawStatus === "active"
        ? "running"
        : rawStatus.includes("stop") || rawStatus.includes("offline")
          ? "stopped"
          : "unknown";

    return {
      configured: true,
      provider: "wispbyte",
      webHost: "cloudflare",
      state: "connected",
      serverId: cfg.serverId,
      hostingStatus,
      lastDeployment: typeof data.updated_at === "string" ? data.updated_at : null,
      message: "Connected to Wispbyte bot host API.",
    };
  } catch {
    return {
      configured: true,
      provider: "wispbyte",
      webHost: "cloudflare",
      state: "disconnected",
      serverId: cfg.serverId,
      hostingStatus: "disconnected",
      lastDeployment: null,
      message: "Unable to reach the configured hosting API URL.",
    };
  }
}

export async function triggerHostingPowerAction(
  action: "start" | "stop" | "restart",
): Promise<{ ok: boolean; state: IntegrationState; message: string }> {
  const cfg = getHostingConfig();
  if (!cfg) {
    return {
      ok: false,
      state: "not_configured",
      message: "Remote power controls are disabled until HOSTING_API_URL, HOSTING_API_KEY, and HOSTING_SERVER_ID are set. Use the Wispbyte panel directly to start, stop, or restart the bot.",
    };
  }

  try {
    const response = await fetch(
      `${cfg.baseUrl}/servers/${encodeURIComponent(cfg.serverId)}/${action}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) {
      return {
        ok: false,
        state: "disconnected",
        message: `Hosting API rejected ${action} with HTTP ${response.status}.`,
      };
    }
    return {
      ok: true,
      state: "connected",
      message: `Wispbyte bot host accepted the ${action} request.`,
    };
  } catch {
    return {
      ok: false,
      state: "disconnected",
      message: `Could not reach the configured hosting API to perform ${action}.`,
    };
  }
}
