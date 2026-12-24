"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, RefreshCw, ShieldCheck } from "lucide-react";

type Action = { id: string; moderator_id: string; target_id: string; action: string; reason: string; created_at: string };
type Warning = { id: string; user_id: string; moderator_id: string; reason: string; created_at: string };
type Data = { actions: Action[]; warnings: Warning[]; counts: Array<{ action: string; total: number }> };

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}
function label(value: string) {
  return value.replace(/[_-]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function ModerationPage({ guildId }: { guildId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/moderation`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load moderation history.");
      setData(result as Data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load moderation history.");
    } finally { setLoading(false); }
  }, [guildId]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  if (loading) return <section className="panel placeholder-panel"><RefreshCw className="servers-spinner" size={22} /><h3>Loading moderation history</h3><p>Reading recent staff actions and warnings.</p></section>;
  if (error) return <section className="panel placeholder-panel"><AlertCircle size={23} /><h3>Moderation data unavailable</h3><p>{error}</p><button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Retry</button></section>;

  return (
    <div className="moderation-dashboard-content">
      <div className="section-heading"><div><h3>Moderation activity</h3><p>Recent recorded actions from Chryna&apos;s moderation commands.</p></div><button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Refresh</button></div>
      <section className="moderation-count-grid">
        {(data?.counts ?? []).map((count) => <article className="panel moderation-count-card" key={count.action}><span>{label(count.action)}</span><strong>{count.total.toLocaleString()}</strong><small>Last 30 days</small></article>)}
        {!data?.counts.length && <article className="panel moderation-count-card"><span>Recorded actions</span><strong>0</strong><small>Last 30 days</small></article>}
      </section>
      <section className="panel moderation-history-panel">
        <div className="panel-heading"><div><h3>Recent staff actions</h3><p>Latest 50 moderation actions.</p></div><ShieldCheck size={18} /></div>
        {!data?.actions.length ? <div className="empty-state"><strong>No moderation actions yet</strong><span>Actions recorded by Chryna will appear here.</span></div> : <div className="ticket-table-wrap"><table className="ticket-table"><thead><tr><th>Action</th><th>Moderator</th><th>Target</th><th>Reason</th><th>Date</th></tr></thead><tbody>{data.actions.map((item) => <tr key={item.id}><td>{label(item.action)}</td><td>{item.moderator_id}</td><td>{item.target_id}</td><td>{item.reason || "—"}</td><td>{dateLabel(item.created_at)}</td></tr>)}</tbody></table></div>}
      </section>
      <section className="panel moderation-history-panel">
        <div className="panel-heading"><div><h3>Recent warnings</h3><p>Latest 50 warning records.</p></div></div>
        {!data?.warnings.length ? <div className="empty-state"><strong>No warnings recorded</strong><span>Warnings issued with Chryna will appear here.</span></div> : <div className="ticket-table-wrap"><table className="ticket-table"><thead><tr><th>Member</th><th>Moderator</th><th>Reason</th><th>Date</th></tr></thead><tbody>{data.warnings.map((item) => <tr key={item.id}><td>{item.user_id}</td><td>{item.moderator_id}</td><td>{item.reason || "—"}</td><td>{dateLabel(item.created_at)}</td></tr>)}</tbody></table></div>}
      </section>
    </div>
  );
}
