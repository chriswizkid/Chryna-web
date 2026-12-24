"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, CircleHelp, RefreshCw, ShieldCheck, ShieldX } from "lucide-react";

type Health = {
  connected: boolean;
  bot?: { id: string; username: string };
  guild?: { name: string };
  channels?: number;
  roles?: number;
  highestRole?: { name: string; position: number } | null;
  database?: boolean;
  checks: Array<{ name: string; ok: boolean; reason: string }>;
  summary: { passed: number; total: number };
};
export default function HealthPage({ guildId }: { guildId: string }) {
  const [data, setData] = useState<Health | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/health`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not complete the health check.");
      setData(result as Health);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete the health check.");
    } finally { setLoading(false); }
  }, [guildId]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  if (loading) return <section className="panel placeholder-panel"><RefreshCw className="servers-spinner" size={22} /><h3>Checking Chryna</h3><p>Verifying Discord access, permissions and database connectivity.</p></section>;
  if (error) return <section className="panel placeholder-panel"><AlertCircle size={23} /><h3>Health check unavailable</h3><p>{error}</p><button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Retry</button></section>;

  return (
    <div className="health-dashboard-content">
      <div className="section-heading"><div><h3>Server health check</h3><p>Find missing bot permissions before they break features.</p></div><button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Run again</button></div>
      {!data?.connected ? <section className="panel health-disconnected"><ShieldX size={25} /><h3>Chryna is not connected to this server</h3><p>Invite the bot to this server before configuring its features.</p></section> : <>
        <section className="panel health-summary">
          <div className="health-summary-icon"><ShieldCheck size={22} /></div>
          <div><strong>{data.guild?.name}</strong><p>Connected as {data.bot?.username}</p></div>
          <span className={data.summary.passed === data.summary.total ? "health-pill good" : "health-pill warning"}>{data.summary.passed}/{data.summary.total} permissions</span>
        </section>
        <div className="health-stat-grid">
          <article className="panel"><span>Database</span><strong className={data.database ? "health-good-text" : "health-bad-text"}>{data.database ? "Connected" : "Unavailable"}</strong></article>
          <article className="panel"><span>Server channels</span><strong>{data.channels ?? 0}</strong></article>
          <article className="panel"><span>Server roles</span><strong>{data.roles ?? 0}</strong></article>
          <article className="panel"><span>Highest bot role</span><strong>{data.highestRole?.name ?? "Not found"}</strong></article>
        </div>
        <section className="panel health-check-list">
          <div className="panel-heading"><div><h3>Required permissions</h3><p>These permissions support Chryna&apos;s dashboard features.</p></div><CircleHelp size={18} /></div>
          {data.checks.map((check) => <div className="health-check-row" key={check.name}>
            <span className={check.ok ? "health-check-icon ok" : "health-check-icon missing"}>{check.ok ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}</span>
            <span><strong>{check.name}</strong><small>{check.ok ? "Permission available" : check.reason}</small></span>
            <span className={check.ok ? "health-check-status ok" : "health-check-status missing"}>{check.ok ? "Ready" : "Missing"}</span>
          </div>)}
        </section>
        <p className="health-footnote">The check reads Discord permissions and database connectivity. It does not change roles, permissions or server settings.</p>
      </>}
    </div>
  );
}
