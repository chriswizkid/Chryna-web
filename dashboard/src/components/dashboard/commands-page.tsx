"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Command, RefreshCw, TrendingUp } from "lucide-react";

type Data = {
  top: Array<{ command_name: string; uses: number }>;
  recent: Array<{ command_name: string; user_id: string; channel_id: string | null; used_at: string }>;
  total: number;
};
function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}
export default function CommandsPage({ guildId }: { guildId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/commands`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load command activity.");
      setData(result as Data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load command activity.");
    } finally { setLoading(false); }
  }, [guildId]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  if (loading) return <section className="panel placeholder-panel"><RefreshCw className="servers-spinner" size={22} /><h3>Loading command activity</h3><p>Reading recent command usage for this server.</p></section>;
  if (error) return <section className="panel placeholder-panel"><AlertCircle size={23} /><h3>Command data unavailable</h3><p>{error}</p><button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Retry</button></section>;

  return (
    <div className="commands-dashboard-content">
      <div className="section-heading"><div><h3>Command activity</h3><p>Usage recorded by Chryna&apos;s prefix and slash commands.</p></div><button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Refresh</button></div>
      <section className="commands-summary-grid">
        <article className="panel commands-summary-card"><span><Command size={16} /> Total uses</span><strong>{(data?.total ?? 0).toLocaleString()}</strong><small>Last 30 days</small></article>
        <article className="panel commands-summary-card"><span><TrendingUp size={16} /> Commands tracked</span><strong>{data?.top.length ?? 0}</strong><small>Distinct commands with activity</small></article>
      </section>
      <section className="panel commands-panel">
        <div className="panel-heading"><div><h3>Most used commands</h3><p>Top 20 by usage in the last 30 days.</p></div></div>
        {!data?.top.length ? <div className="empty-state"><strong>No command usage yet</strong><span>Command activity will appear after members use Chryna.</span></div> : <div className="command-usage-list">{data.top.map((item,index) => <div className="command-usage-row" key={item.command_name}><span className="command-rank">{index+1}</span><code>{item.command_name}</code><strong>{item.uses.toLocaleString()}</strong></div>)}</div>}
      </section>
      <section className="panel commands-panel">
        <div className="panel-heading"><div><h3>Recent command usage</h3><p>Latest 50 recorded command executions.</p></div></div>
        {!data?.recent.length ? <div className="empty-state"><strong>No recent commands</strong><span>There is no command history for this server yet.</span></div> : <div className="ticket-table-wrap"><table className="ticket-table"><thead><tr><th>Command</th><th>User</th><th>Channel</th><th>Used</th></tr></thead><tbody>{data.recent.map((item,index) => <tr key={`${item.command_name}-${item.used_at}-${index}`}><td><code>{item.command_name}</code></td><td>{item.user_id}</td><td>{item.channel_id ?? "—"}</td><td>{dateLabel(item.used_at)}</td></tr>)}</tbody></table></div>}
      </section>
    </div>
  );
}
