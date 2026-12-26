import Link from "next/link";
import { Command, ArrowRight, Info } from "lucide-react";
import SiteHeader from "@/components/marketing/site-header";
import SiteFooter from "@/components/marketing/site-footer";

export default function CommandsPublicPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-16 md:px-8">
        <p className="m-0 text-xs font-semibold tracking-[0.14em] text-indigo-600 uppercase dark:text-indigo-400">
          Command Registry
        </p>
        <h1 className="mt-3 text-3xl font-bold tracking-[-0.025em] md:text-4xl">
          Synced bot commands
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--muted)] md:text-base">
          Chryna only displays commands synced directly from your connected bot instance.
          No placeholder or invented commands are listed here.
        </p>

        <section className="mt-10 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-8 backdrop-blur-xl">
          <div className="flex items-start gap-4">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
              <Command size={20} />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-[var(--foreground)]">
                Bot command registry not connected
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--muted)]">
                Connect your PostgreSQL database and live Bot API (`CHRYNA_BOT_API_URL` and
                `CHRYNA_BOT_API_TOKEN`) to sync registered slash and prefix commands into this
                directory and per-server dashboard.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/servers"
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white no-underline hover:bg-indigo-500"
                >
                  Open Server Dashboard
                  <ArrowRight size={14} />
                </Link>
                <Link
                  href="/docs#bot-api"
                  className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-semibold text-[var(--foreground)] no-underline hover:border-indigo-500/40"
                >
                  View Bot API contract
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-8 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
              <Info size={16} className="text-indigo-500" />
              Per-server command controls
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Once synced, server administrators can search commands, filter by category,
              toggle individual commands on or off per guild, and view real usage totals.
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
              <Info size={16} className="text-indigo-500" />
              Custom commands
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Create server-specific trigger responses inside the dashboard with variables,
              role restrictions, and response previews (25 standard / 100 premium, up to 10,000 characters).
            </p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
