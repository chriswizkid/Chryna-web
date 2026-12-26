"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Command, RefreshCw, Search, TrendingUp } from "lucide-react";
import { useFeedback } from "@/components/ui/feedback";

type UsageData = {
  top: Array<{ command_name: string; uses: number }>;
  recent: Array<{ command_name: string; user_id: string; channel_id: string | null; used_at: string }>;
  total: number;
};

type RegistryCommand = {
  command_name: string;
  category: string;
  description: string | null;
  syntax: string | null;
  enabled: boolean;
  last_synced_at: string | null;
};

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

export default function CommandsPage({ guildId }: { guildId: string }) {
  const { notify } = useFeedback();
  const [data, setData] = useState<UsageData | null>(null);
  const [registry, setRegistry] = useState<RegistryCommand[]>([]);
  const [registryAvailable, setRegistryAvailable] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [usageRes, regRes] = await Promise.all([
        fetch(`/api/dashboard/${guildId}/commands`, { cache: "no-store" }),
        fetch(`/api/v1/guild/${guildId}/commands-registry`, { cache: "no-store" }),
      ]);
      const usageJson = await usageRes.json().catch(() => ({}));
      if (!usageRes.ok) {
        setError(usageJson.error || "Could not load command activity.");
      } else {
        setData(usageJson as UsageData);
      }
      if (regRes.ok) {
        const regJson = await regRes.json();
        setRegistry(Array.isArray(regJson.commands) ? regJson.commands : []);
        setRegistryAvailable(regJson.available === true);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load command activity.");
    } finally {
      setLoading(false);
    }
  }, [guildId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const categories = useMemo(() => {
    const set = new Set(registry.map((cmd) => cmd.category || "general"));
    return ["all", ...Array.from(set).sort()];
  }, [registry]);

  const filteredRegistry = useMemo(() => {
    const q = search.trim().toLowerCase();
    return registry.filter((cmd) => {
      if (categoryFilter !== "all" && (cmd.category || "general") !== categoryFilter) return false;
      if (!q) return true;
      return (
        cmd.command_name.toLowerCase().includes(q) ||
        (cmd.description || "").toLowerCase().includes(q)
      );
    });
  }, [registry, search, categoryFilter]);

  const toggleCommand = async (cmd: RegistryCommand) => {
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/commands-registry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commandName: cmd.command_name, enabled: !cmd.enabled }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not update command.");
      notify(`${cmd.command_name} ${!cmd.enabled ? "enabled" : "disabled"}.`, "success");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Update failed.", "error");
    }
  };

  if (loading) {
    return (
      <section className="panel placeholder-panel">
        <RefreshCw className="servers-spinner" size={22} />
        <h3>Loading commands</h3>
        <p>Checking synced bot commands and usage history.</p>
      </section>
    );
  }

  return (
    <div className="commands-dashboard-content">
      <div className="section-heading">
        <div>
          <h3>Commands &amp; activity</h3>
          <p>Only commands synced from your live bot instance are listed here.</p>
        </div>
        <button className="subtle-button" onClick={() => { setLoading(true); void load(); }}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {/* Synced Registry */}
      <section className="panel commands-panel">
        <div className="panel-heading">
          <div>
            <h3>Bot-registered commands</h3>
            <p>Search, filter, and toggle commands synced from the connected bot.</p>
          </div>
          <span className="font-mono text-xs text-[var(--muted)] tabular-nums">
            {filteredRegistry.length} synced
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs">
            <Search size={14} className="text-[var(--muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search synced commands..."
              className="w-full bg-transparent text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]"
            />
          </label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs text-[var(--foreground)]"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === "all" ? "All categories" : cat}
              </option>
            ))}
          </select>
        </div>

        {!registryAvailable || filteredRegistry.length === 0 ? (
          <div className="empty-state">
            <strong>
              {registryAvailable
                ? "No synced commands match your filter"
                : "Command registry not connected"}
            </strong>
            <span>
              {registryAvailable
                ? "Try clearing your search or syncing your bot."
                : "Connect PostgreSQL and your Bot Control API to sync real commands. No placeholder commands are invented."}
            </span>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {filteredRegistry.map((cmd) => (
              <div key={cmd.command_name} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <code className="font-mono text-sm font-semibold text-indigo-600 dark:text-indigo-300">
                      {cmd.command_name}
                    </code>
                    <span className="text-[11px] text-[var(--muted)]">· {cmd.category}</span>
                  </div>
                  {cmd.description && (
                    <p className="mt-0.5 text-xs text-[var(--muted)]">{cmd.description}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void toggleCommand(cmd)}
                  className={`rounded-lg border px-3 py-1 text-xs font-semibold ${
                    cmd.enabled
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      : "border-[var(--border)] bg-[var(--glass-subtle-bg)] text-[var(--muted)]"
                  }`}
                >
                  {cmd.enabled ? "Enabled" : "Disabled"}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {error && (
        <p className="ticket-panel-error">
          <AlertCircle size={14} /> {error}
        </p>
      )}

      <section className="commands-summary-grid">
        <article className="panel commands-summary-card">
          <span><Command size={16} /> Total uses</span>
          <strong className="font-mono tabular-nums">{(data?.total ?? 0).toLocaleString()}</strong>
          <small>Last 30 days</small>
        </article>
        <article className="panel commands-summary-card">
          <span><TrendingUp size={16} /> Commands tracked</span>
          <strong className="font-mono tabular-nums">{data?.top.length ?? 0}</strong>
          <small>Distinct commands with activity</small>
        </article>
      </section>

      <section className="panel commands-panel">
        <div className="panel-heading">
          <div>
            <h3>Most used commands</h3>
            <p>Top 20 by usage in the last 30 days.</p>
          </div>
        </div>
        {!data?.top.length ? (
          <div className="empty-state">
            <strong>No command usage yet</strong>
            <span>Command activity will appear after members use Chryna.</span>
          </div>
        ) : (
          <div className="command-usage-list">
            {data.top.map((item, index) => (
              <div className="command-usage-row" key={item.command_name}>
                <span className="command-rank font-mono tabular-nums">{index + 1}</span>
                <code>{item.command_name}</code>
                <strong className="font-mono tabular-nums">{item.uses.toLocaleString()}</strong>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel commands-panel">
        <div className="panel-heading">
          <div>
            <h3>Recent command usage</h3>
            <p>Latest 50 recorded command executions.</p>
          </div>
        </div>
        {!data?.recent.length ? (
          <div className="empty-state">
            <strong>No recent commands</strong>
            <span>There is no command history for this server yet.</span>
          </div>
        ) : (
          <div className="ticket-table-wrap">
            <table className="ticket-table">
              <thead>
                <tr>
                  <th>Command</th>
                  <th>User</th>
                  <th>Channel</th>
                  <th>Used</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((item, index) => (
                  <tr key={`${item.command_name}-${item.used_at}-${index}`}>
                    <td><code>{item.command_name}</code></td>
                    <td className="font-mono tabular-nums">{item.user_id}</td>
                    <td className="font-mono tabular-nums">{item.channel_id ?? "—"}</td>
                    <td className="font-mono tabular-nums">{dateLabel(item.used_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
