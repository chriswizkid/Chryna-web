"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, RefreshCw, Save, Settings } from "lucide-react";

export default function GeneralSettingsPage({ guildId }: { guildId: string }) {
  const [prefix, setPrefix] = useState("-");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/general-settings`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load general settings.");
      setPrefix(data.prefix ?? "-");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load general settings.");
    } finally { setLoading(false); }
  }, [guildId]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function save() {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/general-settings`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefix }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save the prefix.");
      setPrefix(data.prefix);
      setNotice("Server prefix updated. The bot will use it immediately.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the prefix.");
    } finally { setSaving(false); }
  }

  if (loading) return <section className="panel placeholder-panel"><RefreshCw className="servers-spinner" size={22} /><h3>Loading server settings</h3><p>Reading the current command prefix.</p></section>;

  return (
    <div className="general-settings-content">
      <div className="section-heading"><div><h3>General settings</h3><p>Configure basic Chryna settings for this server.</p></div><button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Refresh</button></div>
      {error && <p className="ticket-panel-error"><AlertCircle size={14} /> {error}</p>}
      {notice && <p className="ticket-panel-sync"><CheckCircle2 size={14} /> {notice}</p>}
      <section className="panel general-settings-card">
        <div className="panel-heading"><div><h3>Command prefix</h3><p>Used for prefix commands. Slash commands continue to work normally.</p></div><Settings size={18} /></div>
        <label>Prefix<input value={prefix} maxLength={5} onChange={(event) => { setPrefix(event.target.value); setNotice(""); }} placeholder="-" /></label>
        <small>Use 1–5 characters with no spaces. Default: <code>-</code></small>
        <div className="prefix-example"><span>Example</span><code>{prefix || "—"}help</code></div>
        <div className="ticket-editor-actions"><button className="primary-button" disabled={saving} onClick={() => void save()}><Save size={15} /> {saving ? "Saving…" : "Save settings"}</button></div>
      </section>
    </div>
  );
}
