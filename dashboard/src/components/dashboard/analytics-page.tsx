"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, RefreshCw } from "lucide-react";

type AnalyticsResponse = {
  range: string;
  available: boolean;
  databaseMode: "mock" | "postgres";
  summary: {
    joins: number | null;
    leaves: number | null;
    commands: number | null;
    moderation: number | null;
    tickets: number | null;
    automod: number | null;
  };
  series: Array<{ day: string; commands: number }>;
};

const ranges: Array<"7d" | "30d" | "90d"> = ["7d", "30d", "90d"];

export default function AnalyticsPage({ guildId }: { guildId: string }) {
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/analytics?range=${range}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Unable to load analytics.");
      setData(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analytics unavailable.");
    } finally {
      setLoading(false);
    }
  }, [guildId, range]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const cards = [
    { label: "Member joins", value: data?.summary.joins },
    { label: "Member leaves", value: data?.summary.leaves },
    { label: "Commands used", value: data?.summary.commands },
    { label: "Moderation actions", value: data?.summary.moderation },
    { label: "Tickets opened", value: data?.summary.tickets },
    { label: "AutoMod events", value: data?.summary.automod },
  ];

  const series = data?.series ?? [];
  const maxVal = Math.max(1, ...series.map((p) => p.commands));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-1">
          {ranges.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                range === r
                  ? "bg-indigo-600 text-white"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => void load()} className="subtle-button">
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs text-[var(--foreground)]">
          {error}
        </div>
      )}

      {data && !data.available && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-[var(--foreground)]">
          Analytics are unavailable while database mock mode is active. Connect PostgreSQL (`DATABASE_URL`) to display verified historical metrics. No fake charts or numbers are generated.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <article
            key={card.label}
            className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5 backdrop-blur-xl"
          >
            <div className="text-xs font-medium text-[var(--muted)]">{card.label}</div>
            <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
              {loading ? "…" : card.value === null || card.value === undefined ? "—" : card.value.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-[var(--muted)]">
              Last {range === "7d" ? "7 days" : range === "90d" ? "90 days" : "30 days"}
            </div>
          </article>
        ))}
      </div>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Command activity</h3>
            <p className="mt-1 text-xs text-[var(--muted)]">Daily command execution count from PostgreSQL.</p>
          </div>
          <BarChart3 size={18} className="text-[var(--muted)]" />
        </div>

        {series.length === 0 ? (
          <div className="mt-8 rounded-xl border border-dashed border-[var(--border)] p-10 text-center text-xs text-[var(--muted)]">
            {data?.available
              ? "No command usage recorded for this date range."
              : "Waiting for live PostgreSQL data."}
          </div>
        ) : (
          <div className="mt-6 flex h-56 items-end gap-2 overflow-x-auto pb-6">
            {series.map((point) => {
              const pct = Math.max(4, Math.round((point.commands / maxVal) * 100));
              return (
                <div key={point.day} className="group flex min-w-[24px] flex-1 flex-col items-center gap-2">
                  <div className="relative flex h-44 w-full items-end">
                    <div
                      title={`${point.day}: ${point.commands}`}
                      className="w-full rounded-t-md bg-indigo-500/80 transition-opacity hover:opacity-100"
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-[var(--muted)] tabular-nums">
                    {point.day.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
