"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Bot, Menu, X } from "lucide-react";

type SessionInfo = {
  authenticated: boolean;
  user: {
    id: string;
    username: string;
    global_name: string | null;
    avatar: string | null;
  } | null;
  discordOAuthConfigured: boolean;
};

const navLinks = [
  { label: "Features", href: "/#features" },
  { label: "Commands", href: "/commands" },
  { label: "Docs", href: "/docs" },
  { label: "Support", href: "/support" },
];

export default function SiteHeader() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setSession(data);
      })
      .catch(() => {
        // Leave logged-out state intact
      });
    return () => {
      active = false;
    };
  }, []);

  const isLoggedIn = Boolean(session?.authenticated && session?.user);
  const avatarUrl =
    isLoggedIn && session?.user?.avatar
      ? `https://cdn.discordapp.com/avatars/${session.user.id}/${session.user.avatar}.png?size=64`
      : null;

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--glass-chrome-bg)] backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 md:px-8">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap text-[var(--foreground)] no-underline"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-indigo-600 text-white">
            <Bot size={18} strokeWidth={1.8} />
          </span>
          <span className="text-[17px] font-bold tracking-tight">chryna</span>
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label="Primary">
          {navLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="shrink-0 whitespace-nowrap text-sm font-medium text-[var(--muted)] no-underline transition-colors hover:text-[var(--foreground)]"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {isLoggedIn && session?.user ? (
            <Link
              href="/servers"
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--glass-surface-strong)] px-3.5 py-2 text-sm font-semibold text-[var(--foreground)] no-underline transition-colors hover:border-indigo-500/40"
            >
              {avatarUrl ? (
                <Image
                  src={avatarUrl}
                  alt=""
                  width={20}
                  height={20}
                  className="h-5 w-5 rounded-full object-cover"
                  unoptimized
                />
              ) : (
                <span className="grid h-5 w-5 place-items-center rounded-full bg-indigo-600/20 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
                  {session.user.username[0]?.toUpperCase() || "?"}
                </span>
              )}
              Dashboard
            </Link>
          ) : (
            <Link
              href={
                session?.discordOAuthConfigured === false
                  ? "/servers"
                  : "/api/auth/discord/login"
              }
              className="inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white no-underline transition-colors hover:bg-indigo-500"
            >
              Login
            </Link>
          )}
        </div>

        <button
          type="button"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--foreground)] md:hidden"
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          onClick={() => setMobileOpen((prev) => !prev)}
        >
          {mobileOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-[var(--border)] bg-[var(--glass-surface-strong)] px-5 py-4 backdrop-blur-xl md:hidden">
          <nav className="flex flex-col gap-3" aria-label="Mobile">
            {navLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="py-1.5 text-sm font-medium text-[var(--foreground)] no-underline"
              >
                {item.label}
              </Link>
            ))}
            <div className="mt-2 border-t border-[var(--border)] pt-3">
              {isLoggedIn && session?.user ? (
                <Link
                  href="/servers"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white no-underline"
                >
                  Open Dashboard
                </Link>
              ) : (
                <Link
                  href={
                    session?.discordOAuthConfigured === false
                      ? "/servers"
                      : "/api/auth/discord/login"
                  }
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white no-underline"
                >
                  Login with Discord
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
