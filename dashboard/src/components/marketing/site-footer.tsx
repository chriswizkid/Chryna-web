"use client";

import Link from "next/link";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/providers/theme-provider";

export default function SiteFooter() {
  const { theme, toggleTheme } = useTheme();

  return (
    <footer className="border-t border-[var(--border)] bg-[var(--glass-chrome-bg)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 md:flex-row md:items-center md:justify-between md:px-8">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
            chryna
          </span>
          <p className="m-0 text-xs text-[var(--muted)]">
            Discord server management, automation, and administration · © 2026
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs text-[var(--muted)]">
          <Link href="/" className="text-[var(--muted)] no-underline hover:text-[var(--foreground)]">
            Home
          </Link>
          <Link href="/commands" className="text-[var(--muted)] no-underline hover:text-[var(--foreground)]">
            Commands
          </Link>
          <Link href="/docs" className="text-[var(--muted)] no-underline hover:text-[var(--foreground)]">
            Documentation
          </Link>
          <Link href="/support" className="text-[var(--muted)] no-underline hover:text-[var(--foreground)]">
            Support
          </Link>
          <Link href="/servers" className="text-[var(--muted)] no-underline hover:text-[var(--foreground)]">
            Servers
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--glass-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:border-indigo-500/40"
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
            {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>
      </div>
    </footer>
  );
}
