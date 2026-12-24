"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Blocks, CheckCircle2, RefreshCw, Save, ShieldCheck } from "lucide-react";

const features = [
  { key: "general", name: "General", description: "Core commands such as ping and help." },
  { key: "fun_social", name: "Fun & Social", description: "Fun, social and community interaction commands." },
  { key: "moderation", name: "Moderation", description: "Moderation commands and staff actions." },
  { key: "member_management", name: "Member Management", description: "Member tools and role management commands." },
  { key: "utility", name: "Utility", description: "Invite tools and general utilities." },
  { key: "server_information", name: "Server Information", description: "Commands that display server information." },
  { key: "server_management", name: "Server Management", description: "Server management and configuration commands." },
  { key: "server_settings", name: "Server Settings", description: "Prefix, welcome and goodbye setup commands." },
  { key: "tickets", name: "Tickets", description: "Ticket creation and ticket panel interactions." },
] as const;

export default function FeaturesPage({ guildId }: { guildId: string }) {
  const [modules, setModules] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/features`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load feature settings.");
      setModules(data.modules ?? {});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load feature settings.");
    } finally { setLoading(false); }
  }, [guildId]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function save() {
    setSaving(true); setError(""); setNotice("");
    try {
      const values = Object.fromEntries(features.map((feature) => [feature.key, modules[feature.key] !== false]));
      const response = await fetch(`/api/dashboard/${guildId}/features`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modules: values }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save feature settings.");
      setModules(data.modules ?? values);
      setNotice("Feature settings saved. Chryna will apply them to commands and ticket interactions.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save feature settings.");
    } finally { setSaving(false); }
  }

  if (loading) return <section className="panel placeholder-panel"><RefreshCw className="servers-spinner" size={22} /><h3>Loading features</h3><p>Reading this server&apos;s Chryna module settings.</p></section>;

  return (
    <div className="features-dashboard-content">
      <div className="section-heading"><div><h3>Feature controls</h3><p>Enable or disable groups of Chryna commands for this server.</p></div><button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Refresh</button></div>
      {error && <p className="ticket-panel-error"><AlertCircle size={14} /> {error}</p>}
      {notice && <p className="ticket-panel-sync"><CheckCircle2 size={14} /> {notice}</p>}
      <section className="panel features-editor">
        <div className="panel-heading"><div><h3>Command modules</h3><p>Modules are enabled by default unless you turn one off.</p></div><Blocks size={19} /></div>
        <div className="features-list">
          {features.map((feature) => {
            const enabled = modules[feature.key] !== false;
            return <label className="feature-row" key={feature.key}>
              <span className="feature-row-icon"><ShieldCheck size={17} /></span>
              <span className="feature-row-copy"><strong>{feature.name}</strong><small>{feature.description}</small></span>
              <span className={`feature-state ${enabled ? "on" : "off"}`}>{enabled ? "Enabled" : "Disabled"}</span>
              <input type="checkbox" checked={enabled} onChange={(event) => { setModules({ ...modules, [feature.key]: event.target.checked }); setNotice(""); }} />
            </label>;
          })}
        </div>
        <div className="ticket-editor-actions"><button className="primary-button" disabled={saving} onClick={() => void save()}><Save size={15} /> {saving ? "Saving…" : "Save feature settings"}</button></div>
      </section>
    </div>
  );
}
