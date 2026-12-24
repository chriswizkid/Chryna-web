"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, RefreshCw, Save, Users } from "lucide-react";

type Data = {
  enabled: boolean;
  totals: { total: number; active: number; left: number };
  inviters: Array<{ inviter_id: string; total: number; active: number; left: number }>;
};
export default function InviteTrackingPage({ guildId }: { guildId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/invite-tracking`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load invite tracking.");
      setData(result as Data);
      setEnabled(result.enabled === true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load invite tracking.");
    } finally { setLoading(false); }
  }, [guildId]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function save() {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/invite-tracking`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save invite tracking.");
      setEnabled(result.enabled);
      setNotice(result.enabled ? "Invite tracking enabled." : "Invite tracking disabled.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save invite tracking.");
    } finally { setSaving(false); }
  }

  if (loading) return <section className="panel placeholder-panel"><RefreshCw className="servers-spinner" size={22} /><h3>Loading invite statistics</h3><p>Reading tracked invite activity.</p></section>;

  return (
    <div className="invite-dashboard-content">
      <div className="section-heading"><div><h3>Invite tracking</h3><p>Track which invite links bring members into your server.</p></div><button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Refresh</button></div>
      {error && <p className="ticket-panel-error"><AlertCircle size={14} /> {error}</p>}
      {notice && <p className="ticket-panel-sync"><CheckCircle2 size={14} /> {notice}</p>}
      <section className="panel invite-settings-card">
        <div className="panel-heading"><div><h3>Tracking status</h3><p>Chryna records identifiable member joins and departures.</p></div><Users size={19} /></div>
        <label className="ticket-check"><input type="checkbox" checked={enabled} onChange={(event) => { setEnabled(event.target.checked); setNotice(""); }} /> Enable invite tracking</label>
        <p className="invite-note">Chryna needs permission to view server invites. Some joins may be marked as unknown if Discord does not provide enough information to identify the invite used.</p>
        <div className="ticket-editor-actions"><button className="primary-button" disabled={saving} onClick={() => void save()}><Save size={15} /> {saving ? "Saving…" : "Save settings"}</button></div>
      </section>
      <section className="invite-count-grid">
        <article className="panel"><span>Total tracked</span><strong>{data?.totals.total ?? 0}</strong></article>
        <article className="panel"><span>Currently here</span><strong>{data?.totals.active ?? 0}</strong></article>
        <article className="panel"><span>Left</span><strong>{data?.totals.left ?? 0}</strong></article>
      </section>
      <section className="panel invite-leaderboard">
        <div className="panel-heading"><div><h3>Top inviters</h3><p>Top 20 members by identified human invites.</p></div></div>
        {!data?.inviters.length ? <div className="empty-state"><strong>No invite data yet</strong><span>Invite statistics will appear as Chryna identifies new joins.</span></div> : <div className="ticket-table-wrap"><table className="ticket-table"><thead><tr><th>Inviter</th><th>Total</th><th>Currently here</th><th>Left</th></tr></thead><tbody>{data.inviters.map((item) => <tr key={item.inviter_id}><td>{item.inviter_id}</td><td>{item.total}</td><td>{item.active}</td><td>{item.left}</td></tr>)}</tbody></table></div>}
      </section>
    </div>
  );
}
