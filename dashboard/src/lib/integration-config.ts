/**
 * Detects whether external integrations are configured with non-placeholder
 * environment variables. Never exposes secret values and never bypasses auth.
 */

const PLACEHOLDER_PATTERN =
  /^(?:|your[_-].*|placeholder.*|changeme.*|replace[_-].*|example.*|todo.*|<.*>|\.\.\.)$/i;

export function isConfiguredValue(value: string | undefined | null): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return !PLACEHOLDER_PATTERN.test(trimmed);
}

export type DatabaseStatusReason =
  | "connected"
  | "mock_mode_forced"
  | "missing_database_url"
  | "invalid_database_url";

export function getDatabaseUrl(): string | null {
  const raw = process.env.DATABASE_URL;
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  return trimmed || null;
}

export function isValidPostgresUrl(value: string | undefined | null): boolean {
  if (!isConfiguredValue(value)) return false;
  const trimmed = value!.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  if (!/^postgres(?:ql)?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "example.com" || host.includes("placeholder") || host.includes("your-")) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isMockModeForced(): boolean {
  return process.env.CHRYNA_MOCK_MODE?.trim().toLowerCase() === "true";
}

export function getDatabaseStatus(): { configured: boolean; reason: DatabaseStatusReason } {
  if (isMockModeForced()) return { configured: false, reason: "mock_mode_forced" };
  const raw = getDatabaseUrl();
  if (!raw) return { configured: false, reason: "missing_database_url" };
  if (!isValidPostgresUrl(raw)) return { configured: false, reason: "invalid_database_url" };
  return { configured: true, reason: "connected" };
}

export function getDiscordBotToken(): string | null {
  if (isMockModeForced()) return null;
  const token = process.env.DISCORD_BOT_TOKEN ?? process.env.DISCORD_TOKEN;
  return isConfiguredValue(token) ? token!.trim() : null;
}

export function getBotApiConfig(): { baseUrl: string; token: string } | null {
  if (isMockModeForced()) return null;
  const url = process.env.CHRYNA_BOT_API_URL;
  const token = process.env.CHRYNA_BOT_API_TOKEN;
  if (!isConfiguredValue(url) || !isConfiguredValue(token)) return null;
  try {
    const parsed = new URL(url!.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return { baseUrl: parsed.origin + parsed.pathname.replace(/\/+$/, ""), token: token!.trim() };
  } catch {
    return null;
  }
}

export function getHostingConfig(): { baseUrl: string; apiKey: string; serverId: string } | null {
  if (isMockModeForced()) return null;
  const baseUrl = process.env.HOSTING_API_URL;
  const apiKey = process.env.HOSTING_API_KEY;
  const serverId = process.env.HOSTING_SERVER_ID;
  if (!isConfiguredValue(baseUrl) || !isConfiguredValue(apiKey) || !isConfiguredValue(serverId)) {
    return null;
  }
  try {
    const parsed = new URL(baseUrl!.trim());
    if (parsed.protocol !== "https:") return null;
    return {
      baseUrl: parsed.origin + parsed.pathname.replace(/\/+$/, ""),
      apiKey: apiKey!.trim(),
      serverId: serverId!.trim(),
    };
  } catch {
    return null;
  }
}

/**
 * Server-only owner IDs loaded from CHRYNA_OWNER_IDS (capped at 3).
 * Never serialize or return these values to the browser or public endpoints.
 */
export function getEnvOwnerIds(): Set<string> {
  const ids = (process.env.CHRYNA_OWNER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => /^\d{17,20}$/.test(id))
    .slice(0, 3);
  return new Set(ids);
}

export function isDiscordOAuthConfigured(): boolean {
  if (isMockModeForced()) return false;
  return (
    isConfiguredValue(process.env.DISCORD_CLIENT_ID) &&
    isConfiguredValue(process.env.DISCORD_CLIENT_SECRET) &&
    isConfiguredValue(process.env.DISCORD_REDIRECT_URI) &&
    isConfiguredValue(process.env.SESSION_SECRET)
  );
}

export function getIntegrationReadiness() {
  const dbStatus = getDatabaseStatus();
  const databaseConfigured = dbStatus.configured;
  const discordBotConfigured = Boolean(getDiscordBotToken());
  const sessionConfigured = !isMockModeForced() && isConfiguredValue(process.env.SESSION_SECRET);
  const discordClientConfigured =
    !isMockModeForced() &&
    isConfiguredValue(process.env.DISCORD_CLIENT_ID) &&
    isConfiguredValue(process.env.DISCORD_CLIENT_SECRET) &&
    isConfiguredValue(process.env.DISCORD_REDIRECT_URI);
  const botApiConfigured = Boolean(getBotApiConfig());
  const hostingConfigured = Boolean(getHostingConfig());

  return {
    databaseConfigured,
    databaseReason: dbStatus.reason,
    discordBotConfigured,
    discordOAuthConfigured: discordClientConfigured && sessionConfigured,
    sessionConfigured,
    publicClientIdConfigured: isConfiguredValue(process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID),
    botApiConfigured,
    hostingConfigured,
    mockMode: isMockModeForced() || !databaseConfigured || !discordBotConfigured,
  };
}
