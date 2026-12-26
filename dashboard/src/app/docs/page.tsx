import Link from "next/link";
import SiteHeader from "@/components/marketing/site-header";
import SiteFooter from "@/components/marketing/site-footer";

const envRows = [
  {
    name: "SESSION_SECRET",
    scope: "Local Dev & Production",
    purpose: "32+ character secret used to encrypt JWE HttpOnly Discord session cookies.",
  },
  {
    name: "DISCORD_CLIENT_ID",
    scope: "Local Dev & Production",
    purpose: "Discord OAuth2 application client ID.",
  },
  {
    name: "DISCORD_CLIENT_SECRET",
    scope: "Local Dev & Production",
    purpose: "Discord OAuth2 application client secret (server-only).",
  },
  {
    name: "DISCORD_REDIRECT_URI",
    scope: "Local Dev & Production",
    purpose: "Exact callback URI pointing to /api/auth/discord/callback.",
  },
  {
    name: "NEXT_PUBLIC_DISCORD_CLIENT_ID",
    scope: "Optional (Public)",
    purpose: "Public application ID used for generating guild bot invite links.",
  },
  {
    name: "DISCORD_BOT_TOKEN",
    scope: "Production",
    purpose: "Server-only token for guild metadata, channels, roles, and installation checks.",
  },
  {
    name: "DATABASE_URL",
    scope: "Production",
    purpose: "PostgreSQL connection string. Mock fallback activates automatically when unset.",
  },
  {
    name: "PGSSLMODE / PG_POOL_MAX",
    scope: "Production (Optional)",
    purpose: "TLS mode and connection pool cap for PostgreSQL.",
  },
  {
    name: "CHRYNA_OWNER_IDS",
    scope: "Production",
    purpose: "Comma-separated Discord user IDs (strictly capped at 3) authorized for /owner.",
  },
  {
    name: "CHRYNA_BOT_API_URL",
    scope: "Production",
    purpose: "Base URL for your Chryna bot control HTTP API.",
  },
  {
    name: "CHRYNA_BOT_API_TOKEN",
    scope: "Production",
    purpose: "Bearer token used to authenticate dashboard-to-bot API requests.",
  },
  {
    name: "HOSTING_API_URL / HOSTING_API_KEY / HOSTING_SERVER_ID",
    scope: "Optional (Wispbyte / custom)",
    purpose: "Optional remote bot-host status/power API credentials. Not required if you manage the bot directly inside Wispbyte.",
  },
];

export default function DocsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-16 md:px-8">
        <p className="m-0 text-xs font-semibold tracking-[0.14em] text-indigo-600 uppercase dark:text-indigo-400">
          Documentation
        </p>
        <h1 className="mt-3 text-3xl font-bold tracking-[-0.025em] md:text-4xl">
          Architecture &amp; setup guide
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--muted)] md:text-base">
          How Chryna handles Discord OAuth2, PostgreSQL persistence, Bot API execution,
          Cloudflare web hosting, Wispbyte bot hosting, and three-owner security isolation.
        </p>

        <div className="mt-12 space-y-12">
          <section id="architecture">
            <h2 className="text-xl font-semibold text-[var(--foreground)]">
              1. Architecture overview
            </h2>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              {[
                {
                  title: "Authentication",
                  body: "Encrypted JWE HttpOnly cookies via jose with Discord OAuth2 code exchange and automatic token refresh.",
                },
                {
                  title: "Database layer",
                  body: "Parameterized PostgreSQL queries via pg Pool with safe mock fallback when DATABASE_URL is absent or placeholder.",
                },
                {
                  title: "Execution boundary",
                  body: "Discord actions, command sync, and hosting controls proxy strictly through server routes with same-origin checks.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5"
                >
                  <h3 className="text-sm font-semibold text-[var(--foreground)]">{item.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">{item.body}</p>
                </div>
              ))}
            </div>
          </section>

          <section id="env">
            <h2 className="text-xl font-semibold text-[var(--foreground)]">
              2. Environment variables
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Never commit real credentials. Copy <code className="font-mono text-xs">.env.example</code> and set values in your runtime environment.
            </p>
            <div className="mt-4 overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)]">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wider text-[var(--muted)]">
                    <th className="px-4 py-3 font-semibold">Variable</th>
                    <th className="px-4 py-3 font-semibold">Scope</th>
                    <th className="px-4 py-3 font-semibold">Purpose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {envRows.map((row) => (
                    <tr key={row.name}>
                      <td className="px-4 py-3 font-mono text-xs text-indigo-600 dark:text-indigo-300">
                        {row.name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--muted)]">
                        {row.scope}
                      </td>
                      <td className="px-4 py-3 text-xs leading-relaxed text-[var(--foreground)]">
                        {row.purpose}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="discord-oauth">
            <h2 className="text-xl font-semibold text-[var(--foreground)]">
              3. Discord OAuth2 setup
            </h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-[var(--muted)]">
              <li>Create an application in the Discord Developer Portal and copy its Client ID and Client Secret.</li>
              <li>Add your callback URL (<code className="font-mono text-xs">/api/auth/discord/callback</code>) under OAuth2 Redirects.</li>
              <li>Set <code className="font-mono text-xs">SESSION_SECRET</code> to a random 32+ character string before enabling sign-in.</li>
              <li>Keep <code className="font-mono text-xs">DISCORD_BOT_TOKEN</code> strictly server-side; never prefix it with <code className="font-mono text-xs">NEXT_PUBLIC_</code>.</li>
            </ol>
          </section>

          <section id="bot-api">
            <h2 className="text-xl font-semibold text-[var(--foreground)]">
              4. Bot API contract
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              When configured, the dashboard forwards authenticated requests using{" "}
              <code className="font-mono text-xs">Authorization: Bearer &lt;CHRYNA_BOT_API_TOKEN&gt;</code>{" "}
              to your bot service. Moderation actions require explicit confirmation from the bot API before
              reporting success; when unreachable, the dashboard stays in an honest disconnected state.
            </p>
            <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-4 font-mono text-xs leading-relaxed text-[var(--foreground)]">
              <div>POST /guilds/:guildId/moderation/actions</div>
              <div>POST /guilds/:guildId/sync</div>
              <div>GET  /guilds/:guildId/commands</div>
              <div>GET  /health</div>
            </div>
          </section>

          <section id="hosting">
            <h2 className="text-xl font-semibold text-[var(--foreground)]">
              5. Hosting (Cloudflare &amp; Wispbyte)
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              The Chryna website runs on <strong>Cloudflare</strong> while the Discord bot runs on{" "}
              <strong>Wispbyte</strong>. No ModVC API key or app ID is used or required. If you
              later expose a status/power endpoint for your Wispbyte bot container, you can optionally
              set <code className="font-mono text-xs">HOSTING_API_URL</code>,{" "}
              <code className="font-mono text-xs">HOSTING_API_KEY</code>, and{" "}
              <code className="font-mono text-xs">HOSTING_SERVER_ID</code> on the server.
            </p>
          </section>

          <section id="security">
            <h2 className="text-xl font-semibold text-[var(--foreground)]">
              6. Three-owner security model
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Global platform administration is enforced server-side by{" "}
              <code className="font-mono text-xs">requireOwner()</code>, capped at three Discord user IDs,
              and never returned to client bundles or public endpoints. All mutation routes apply same-origin
              checks, rate limiting, input validation, and audit logging.
            </p>
            <div className="mt-6">
              <Link
                href="/support"
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-semibold text-[var(--foreground)] no-underline hover:border-indigo-500/40"
              >
                Check live integration readiness
              </Link>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
