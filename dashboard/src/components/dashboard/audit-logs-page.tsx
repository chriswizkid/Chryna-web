"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, RefreshCw, Save, ScrollText } from "lucide-react";

type Channel = { id: string; name: string; type: number };
type AuditSettings = {
  enabled: boolean;
  channelId: string;
  events: { messages: boolean; members: boolean; channels: boolean; roles: boolean; bans: boolean };
};
const defaults: AuditSettings = {
  enabled: false, channelId: "",
  events: { messages: false, members: false, channels: false, roles: false, bans: false },
};
const groups = [
  { key: "messages", label: "Messages", description: "Message edits and deletions." },
  { key: "members", label: "Members", description: "Member joins, leaves, nickname and role changes." },
  { key: "channels", label: "Channels", description: "Channel creation and deletion." },
  { key: "roles", label: "Roles", description: "Role creation and deletion." },
  { key: "bans", label: "Bans", description: "Member bans and unbans." },
] as const;

export default function AuditLogsPage({ guildId }: { guildId: string }) {
  const [settings, setSettings] = useState<AuditSettings>(defaults);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [settingsResponse, resourcesResponse] = await Promise.all([
        fetch(`/api/dashboard/${guildId}/audit-logs`, { cache: "no-store" }),
        fetch(`/api/dashboard/${guildId}/ticket-resources`, { cache: "no-store" }),
      ]);
      const data = await settingsResponse.json();
      if (!settingsResponse.ok) throw new Error(data.error || "Could not load audit log settings.");
      const resources = await resourcesResponse.json();
      if (!resourcesResponse.ok) throw new Error(resources.error || "Could not load server channels.");
      setSettings({
        enabled: data.settings?.enabled === true,
        channelId: data.settings?.channelId ?? "",
        events: { ...defaults.events, ...(data.settings?.events ?? {}) },
      });
      setChannels((resources.channels ?? []).filter((channel: Channel) => channel.type === 0));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load audit log settings.");
    } finally { setLoading(false); }
  }, [guildId]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function save() {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/audit-logs`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save audit log settings.");
      setSettings({ ...settings, ...result.settings });
      setNotice("Audit log settings saved. Chryna will use them for new events.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save audit log settings.");
    } finally { setSaving(false); }
  }

  if (loading) return <section className="panel placeholder-panel"><RefreshCw className="servers-spinner" size={22} /><h3>Loading audit settings</h3><p>Reading the selected server&apos;s audit log configuration.</p></section>;

  return (
    <div className="audit-dashboard-content">
      <div className="section-heading">
        <div><h3>Audit log settings</h3><p>Choose which server events Chryna sends to your audit channel.</p></div>
        <button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Refresh</button>
      </div>
      {error && <p className="ticket-panel-error"><AlertCircle size={14} /> {error}</p>}
      {notice && <p className="ticket-panel-sync"><CheckCircle2 size={14} /> {notice}</p>}
      <section className="panel audit-editor">
        <div className="panel-heading"><div><h3>Audit destination</h3><p>Chryna posts event embeds to this channel.</p></div><ScrollText size={19} /></div>
        <label className="ticket-check"><input type="checkbox" checked={settings.enabled} onChange={(event) => setSettings({ ...settings, enabled: event.target.checked })} /> Enable audit logging</label>
        <label className="audit-channel-label">Log channel<select value={settings.channelId} onChange={(event) => setSettings({ ...settings, channelId: event.target.value })}><option value="">Select a text channel</option>{channels.map((channel) => <option key={channel.id} value={channel.id}>#{channel.name}</option>)}</select></label>
        <div className="audit-event-list">
          <div><h4>Events to record</h4><p>Enable only the event groups you want Chryna to send.</p></div>
          {groups.map((group) => (
            <label className="audit-event-row" key={group.key}>
              <span><strong>{group.label}</strong><small>{group.description}</small></span>
              <input type="checkbox" checked={settings.events[group.key]} onChange={(event) => setSettings({ ...settings, events: { ...settings.events, [group.key]: event.target.checked } })} />
            </label>
          ))}
        </div>
        <div className="ticket-editor-actions"><button className="primary-button" disabled={saving} onClick={() => void save()}><Save size={15} /> {saving ? "Saving…" : "Save audit settings"}</button></div>
      </section>
    </div>
  );
}
