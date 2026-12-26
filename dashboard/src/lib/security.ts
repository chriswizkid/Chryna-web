import "server-only";

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

/**
 * Lightweight sliding-window in-memory rate limiter for API mutations and auth routes.
 * Note: Per-process memory; pair with edge/KV rate limiting in multi-instance production.
 */
export function checkRateLimit(
  key: string,
  limit = 30,
  windowMs = 60_000,
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: 0,
  };
}

/**
 * Validates outbound webhook URLs against SSRF vectors (blocks loopback,
 * link-local, metadata, and private RFC1918 ranges). Restricts to https:.
 */
export function validateSafeWebhookUrl(raw: string): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, error: "Enter a valid HTTPS URL." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Webhook destinations must use HTTPS." };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: "Webhook URLs must not contain embedded credentials." };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal" ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^fc|^fd|^fe80/i.test(host)
  ) {
    return { ok: false, error: "Webhook URL cannot target private or local network addresses." };
  }

  return { ok: true, url: parsed };
}

/**
 * Masks sensitive webhook URLs so private tokens are never exposed in responses or UI.
 */
export function maskWebhookUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length === 0) return `${parsed.origin}/***`;
    const last = parts[parts.length - 1];
    const maskedLast = last.length > 6 ? `${last.slice(0, 3)}••••${last.slice(-3)}` : "••••••";
    parts[parts.length - 1] = maskedLast;
    return `${parsed.origin}/${parts.join("/")}`;
  } catch {
    return "https://••••••";
  }
}

export function verifySameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser clients / same-origin fetch without Origin header
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}

export function safeImageUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
