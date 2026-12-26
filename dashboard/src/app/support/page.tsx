"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, MinusCircle, RefreshCw } from "lucide-react";
import SiteHeader from "@/components/marketing/site-header";
import SiteFooter from "@/components/marketing/site-footer";

type ReadinessStatus = {
  mockMode: boolean;
  databaseConfigured: boolean;
  discordOAuthConfigured: boolean;
  discordBotTokenConfigured: boolean;
  botApiConfigured: boolean;
  hostingConfigured: boolean;
  ownerIdsConfigured: boolean;
};

const items: Array<{ key: keyof Omit<ReadinessStatus, "mockMode">; label: string; detail: string }> = [
  {
    key: "discordOAuthConfigured",
    label: "Discord OAuth2",
    detail: "Requires DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DISCORD_REDIRECT_URI, and SESSION_SECRET.",
  },
  {
    key: "discordBotTokenConfigured",
    label: "Discord Bot Token",
    detail: "Requires DISCORD_BOT_TOKEN for guild installation checks, channels, and roles.",
  },
  {
    key: "databaseConfigured",
    label: "PostgreSQL Database",
    detail: "Requires a valid DATABASE_URL. Run migrations/007_dashboard_access.sql and 008_platform_tables.sql.",
  },
  {
    key: "botApiConfigured",
    label: "Bot Control API",
    detail: "Requires CHRYNA_BOT_API_URL and CHRYNA_BOT_API_TOKEN for live moderation actions and command sync.",
  },
  {
    key: "hostingConfigured",
    label: "Bot Host API (Wispbyte · Optional)",
    detail: "Optional HOSTING_API_URL, HOSTING_API_KEY, and HOSTING_SERVER_ID for remote controls in /owner. Website runs on Cloudflare.",
  },
  {
    key: "ownerIdsConfigured",
    label: "Verified Owners (Max 3)",
    detail: "Requires CHRYNA_OWNER_IDS with up to three Discord user IDs.",
  },
];

export default function SupportPage() {
  const [status, setStatus] = useState<ReadinessStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/integrations/status", { cache: "no-store" });
      if (res.ok) {
        setStatus(await res.json());
      } else {
        setStatus(null);
      }
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(loadStatus);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-16 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="m-0 text-xs font-semibold tracking-[0.14em] text-indigo-600 uppercase dark:text-indigo-400">
              Support &amp; Readiness
            </p>
            <h1 className="mt-3 text-3xl font-bold tracking-[-0.025em] md:text-4xl">
              Integration checklist
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
              Live boolean readiness flags reported directly by the server. No secrets, tokens,
              or owner identifiers are ever exposed.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--glass-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--foreground)] transition-colors hover:border-indigo-500/40 disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>

        <div className="mt-8 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5 text-sm">
          <strong className="text-[var(--foreground)]">Runtime mode:</strong>{" "}
          <span className="text-[var(--muted)]">
            {loading
              ? "Checking server..."
              : status?.mockMode
                ? "Safe placeholder mode (no production Discord or database connections active)"
                : status
                  ? "Live integrations configured"
                  : "Unable to query readiness endpoint"}
          </span>
        </div>

        <div className="mt-6 divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] backdrop-blur-xl">
          {items.map((item) => {
            const ready = Boolean(status?.[item.key]);
            return (
              <div
                key={item.key}
                className="flex flex-col gap-2 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    {ready ? (
                      <CheckCircle2 size={16} className="shrink-0 text-emerald-500" />
                    ) : (
                      <MinusCircle size={16} className="shrink-0 text-[var(--muted)]" />
                    )}
                    <span className="text-sm font-semibold text-[var(--foreground)]">
                      {item.label}
                    </span>
                  </div>
                  <p className="mt-1 pl-6 text-xs leading-relaxed text-[var(--muted)]">
                    {item.detail}
                  </p>
                </div>
                <span
                  className={`shrink-0 pl-6 text-xs font-semibold sm:pl-0 ${
                    ready
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {loading ? "Checking" : ready ? "Configured" : "Not configured"}
                </span>
              </div>
            );
          })}
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/docs"
            className="inline-flex items-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white no-underline hover:bg-indigo-500"
          >
            Read setup docs
          </Link>
          <Link
            href="/servers"
            className="inline-flex items-center rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-semibold text-[var(--foreground)] no-underline hover:border-indigo-500/40"
          >
            Go to server selector
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
