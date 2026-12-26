"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Bot,
  ChevronDown,
  Command,
  Lock,
  MessageSquare,
  Server,
  ShieldCheck,
  Ticket,
  Users,
  Webhook,
} from "lucide-react";

type AuthSummary = {
  authenticated: boolean;
  discordOAuthConfigured: boolean;
};

const capabilities = [
  {
    icon: ShieldCheck,
    title: "Moderation & AutoMod",
    description:
      "Review case history, filter warnings, tune anti-spam rules, and issue bot-confirmed actions with full audit trails.",
    span: "md:col-span-2",
  },
  {
    icon: Ticket,
    title: "Structured ticket workflows",
    description:
      "Multi-panel intake forms with up to 12 custom questions, role scoping, and independent transcript settings.",
    span: "md:col-span-1",
  },
  {
    icon: Users,
    title: "Roles & automation",
    description:
      "Assign join, first-boost, and second-boost roles cleanly. Delegate scoped role managers without granting Administrator.",
    span: "md:col-span-1",
  },
  {
    icon: Command,
    title: "Custom commands",
    description:
      "Build trigger-based responses with variables, role restrictions, and live previews — up to 25 standard or 100 premium.",
    span: "md:col-span-1",
  },
  {
    icon: Webhook,
    title: "Protected webhooks",
    description:
      "Create event webhooks with masked URLs, SSRF validation, test pings, and delivery logs per server.",
    span: "md:col-span-1",
  },
  {
    icon: BarChart3,
    title: "Honest analytics",
    description:
      "Track real command usage, ticket volume, and member activity across 7, 30, and 90 days — zero invented metrics.",
    span: "md:col-span-1",
  },
  {
    icon: Server,
    title: "Backups & settings",
    description:
      "Export portable JSON snapshots, inspect server permissions, track configuration sync jobs, and restore safely.",
    span: "md:col-span-2",
  },
];

const ticketCategories = [
  "General Support",
  "Custom Role · 2+ boosts",
  "Host Giveaway",
  "Giveaway Prize Claim",
  "Content Creator · 400+ followers",
  "Pro Player · Diamond 1+ or exception",
];

const faqs = [
  {
    q: "Does Chryna require Discord Administrator permission to log in?",
    a: "No. Logging in uses Discord OAuth2 to verify your identity and list your guilds. Server management is enforced strictly per guild using verified Manage Server, Administrator, or server owner permissions.",
  },
  {
    q: "What happens when the bot API or database is disconnected?",
    a: "Chryna displays honest disconnected states instead of fabricating statistics, command lists, or successful actions. Changes that require bot execution stay blocked or marked pending sync until the integration responds.",
  },
  {
    q: "How are transcripts and credentials handled in backups?",
    a: "Backups export server configuration only. Ticket transcripts, OAuth tokens, webhook secrets, and environment credentials are always excluded from backup archives.",
  },
  {
    q: "How does the Three-Owner Administration Panel work?",
    a: "Platform-level controls for registered bots, hosting status, and global logs are isolated inside /owner and verified strictly on the server for a maximum of three designated owner accounts. Owner IDs are never exposed to the browser.",
  },
  {
    q: "Are Discord bot status and Wispbyte hosting status the same thing?",
    a: "No. Your website runs on Cloudflare, the bot runs on Wispbyte, and live Discord gateway heartbeats are tracked separately so you can tell immediately whether an issue is the bot host or the Discord process.",
  },
];

export default function HomePage() {
  const [auth, setAuth] = useState<AuthSummary | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [securityImgFailed, setSecurityImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setAuth(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const primaryHref = auth?.authenticated
    ? "/servers"
    : auth?.discordOAuthConfigured === false
      ? "/servers"
      : "/api/auth/discord/login";
  const primaryLabel = auth?.authenticated ? "Open Dashboard" : "Sign in with Discord";

  return (
    <div className="bg-[var(--background)] text-[var(--foreground)]">
      {/* Hero */}
      <section className="mx-auto max-w-6xl px-5 pt-14 pb-16 md:px-8 md:pt-20 md:pb-24">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <p className="m-0 text-xs font-semibold tracking-[0.14em] text-indigo-600 uppercase dark:text-indigo-400">
              Discord Server Management
            </p>
            <h1
              className="mt-4 font-bold tracking-[-0.03em] text-[var(--foreground)]"
              style={{ fontSize: "clamp(2.25rem, 4.2vw, 3.65rem)", lineHeight: 1.07 }}
            >
              Calm, verified control for serious Discord servers.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--muted)]">
              Manage moderation, tickets, automation, custom commands, webhooks, backups,
              and staff access from one liquid-glass dashboard built around real server permissions
              and honest bot connectivity.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href={primaryHref}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-indigo-500"
              >
                {primaryLabel}
                <ArrowRight size={15} />
              </Link>
              <Link
                href="/docs"
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--glass-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--foreground)] no-underline transition-colors hover:border-indigo-500/40"
              >
                Read documentation
              </Link>
            </div>

            <p className="mt-6 text-xs text-[var(--muted)]">
              Discord OAuth2 · Per-guild RBAC · Three-owner isolation · PostgreSQL persistence
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-2 shadow-sm">
              {!heroImgFailed ? (
                <img
                  src="/images/chryna-hero.jpg"
                  alt="Smoked glass and anodized aluminum panels representing Chryna's layered dashboard architecture"
                  className="aspect-[16/10] w-full rounded-xl object-cover"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                />
              ) : (
                <div className="grid aspect-[16/10] w-full place-items-center rounded-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-950 p-8 text-center text-white">
                  <div>
                    <Bot size={36} className="mx-auto text-indigo-300" />
                    <p className="mt-3 text-sm font-medium text-slate-200">
                      Chryna Control Surface
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Feature Bento Grid */}
      <section id="features" className="border-t border-[var(--border)] py-20 md:py-24">
        <div className="mx-auto max-w-6xl px-5 md:px-8">
          <div className="max-w-2xl">
            <p className="m-0 text-xs font-semibold tracking-[0.14em] text-indigo-600 uppercase dark:text-indigo-400">
              Platform Modules
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-[-0.025em] text-[var(--foreground)] md:text-4xl">
              Fifteen focused sections, zero clutter.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)] md:text-base">
              Every module maps cleanly to a real server workflow — from daily moderation
              and welcome messages to webhook delivery logs and configuration snapshots.
            </p>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {capabilities.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className={`rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl transition-colors hover:border-indigo-500/35 ${item.span}`}
                >
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
                    <Icon size={19} strokeWidth={1.75} />
                  </div>
                  <h3 className="mt-5 text-base font-semibold text-[var(--foreground)]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                    {item.description}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Ticket & Automation Detail Split */}
      <section className="border-t border-[var(--border)] py-20 md:py-24">
        <div className="mx-auto grid max-w-6xl items-start gap-12 px-5 md:grid-cols-12 md:px-8">
          <div className="md:col-span-5">
            <p className="m-0 text-xs font-semibold tracking-[0.14em] text-indigo-600 uppercase dark:text-indigo-400">
              Tickets & Automation
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-[-0.025em] text-[var(--foreground)]">
              Pre-built intake flows ready for active communities.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">
              Configure multiple panels per guild, enforce staff roles, collect up to twelve
              structured answers per ticket, and toggle transcripts independently across three
              modes: existing channel, auto-create channel, or disabled.
            </p>
            <div className="mt-6 flex items-center gap-3 text-sm text-[var(--foreground)]">
              <MessageSquare size={16} className="text-indigo-500" />
              Welcome &amp; goodbye embeds with live variable preview
            </div>
          </div>

          <div className="md:col-span-7">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                <span className="text-xs font-semibold tracking-wider text-[var(--muted)] uppercase">
                  Included Ticket Templates
                </span>
                <span className="font-mono text-xs text-[var(--muted)] tabular-nums">
                  6 categories · max 12 questions
                </span>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {ticketCategories.map((label, idx) => (
                  <div
                    key={label}
                    className="flex items-center justify-between py-3.5 text-sm"
                  >
                    <span className="font-medium text-[var(--foreground)]">{label}</span>
                    <span className="font-mono text-xs text-[var(--muted)] tabular-nums">
                      0{idx + 1}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Security & Three-Owner Architecture */}
      <section className="border-t border-[var(--border)] py-20 md:py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-12 md:px-8">
          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-2">
              {!securityImgFailed ? (
                <img
                  src="/images/chryna-security.jpg"
                  alt="Three vertical graphite glass panes representing Chryna's isolated three-owner administration architecture"
                  className="aspect-[4/3] w-full rounded-xl object-cover"
                  referrerPolicy="no-referrer"
                  onError={() => setSecurityImgFailed(true)}
                />
              ) : (
                <div className="grid aspect-[4/3] w-full place-items-center rounded-xl bg-slate-900 text-slate-300">
                  <Lock size={32} />
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-6">
            <p className="m-0 text-xs font-semibold tracking-[0.14em] text-indigo-600 uppercase dark:text-indigo-400">
              Security &amp; Isolation
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-[-0.025em] text-[var(--foreground)]">
              Server-verified permissions on every route.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">
              Client-side flags never grant access. Every dashboard endpoint re-checks guild
              permissions on the server, masks secrets before returning responses, validates
              webhook destinations, and enforces strict same-origin and rate limits on mutations.
            </p>

            <dl className="mt-8 grid gap-5 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Sessions
                </dt>
                <dd className="mt-1 text-sm font-medium text-[var(--foreground)]">
                  Encrypted JWE HttpOnly cookies with automatic token refresh
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Owner Boundary
                </dt>
                <dd className="mt-1 text-sm font-medium text-[var(--foreground)]">
                  Maximum 3 verified owners, isolated inside /owner
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Webhook Safety
                </dt>
                <dd className="mt-1 text-sm font-medium text-[var(--foreground)]">
                  HTTPS-only validation blocking internal and loopback addresses
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Hosting Separation
                </dt>
                <dd className="mt-1 text-sm font-medium text-[var(--foreground)]">
                  Cloudflare web host and Wispbyte bot host tracked separately from Discord gateway
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-[var(--border)] py-20 md:py-24">
        <div className="mx-auto max-w-3xl px-5 md:px-8">
          <div className="text-center">
            <p className="m-0 text-xs font-semibold tracking-[0.14em] text-indigo-600 uppercase dark:text-indigo-400">
              FAQ
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-[-0.025em] text-[var(--foreground)]">
              Common questions
            </h2>
          </div>

          <div className="mt-10 divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] backdrop-blur-xl">
            {faqs.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left text-sm font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--glass-subtle-bg)]"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      size={16}
                      className={`shrink-0 text-[var(--muted)] transition-transform ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm leading-relaxed text-[var(--muted)]">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-12 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-8 text-center">
            <h3 className="text-xl font-semibold text-[var(--foreground)]">
              Ready to inspect your workspace?
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--muted)]">
              Check live integration readiness or sign in with Discord to select a managed server.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={primaryHref}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white no-underline hover:bg-indigo-500"
              >
                {primaryLabel}
              </Link>
              <Link
                href="/support"
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--border)] px-5 py-2.5 text-sm font-semibold text-[var(--foreground)] no-underline hover:border-indigo-500/40"
              >
                Integration status
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
