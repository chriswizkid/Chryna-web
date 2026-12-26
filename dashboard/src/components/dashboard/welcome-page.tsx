"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, MessageSquare, RefreshCw, Save } from "lucide-react";

type Channel = { id: string; name: string; type: number };
type MessageSettings = {
  enabled: boolean;
  channelId: string;
  message: string;
  embedColor?: string;
  imageUrl?: string;
};
type Config = { welcome: MessageSettings; goodbye: MessageSettings };

const defaults: Config = {
  welcome: {
    enabled: false,
    channelId: "",
    message: "Welcome {user} to **{server}**! You are member #{member.count}.",
    embedColor: "#6366f1",
    imageUrl: "",
  },
  goodbye: {
    enabled: false,
    channelId: "",
    message: "Goodbye **{username}**. We'll miss you!",
    embedColor: "#64748b",
    imageUrl: "",
  },
};
const variables = [
  ["{user}", "Mention the member"],
  ["{username}", "Username"],
  ["{userid}", "Discord user ID"],
  ["{server}", "Server name"],
  ["{member.count}", "Member count"],
  ["{numberofmembers}", "Member count (legacy alias)"],
  ["{servericon}", "Server icon URL"],
  ["{useravatar}", "Member avatar URL"],
  ["{inviter}", "Inviter mention, if known"],
] as const;

function preview(template: string) {
  return template
    .replaceAll("{user}", "@NewMember")
    .replaceAll("{username}", "NewMember")
    .replaceAll("{userid}", "123456789012345678")
    .replaceAll("{server}", "Your Server")
    .replaceAll("{member.count}", "128")
    .replaceAll("{numberofmembers}", "128")
    .replaceAll("{servericon}", "https://example.com/server-icon.png")
    .replaceAll("{useravatar}", "https://example.com/member-avatar.png")
    .replaceAll("{inviter}", "@Inviter");
}

export default function WelcomePage({ guildId }: { guildId: string }) {
  const [config, setConfig] = useState<Config>(defaults);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<"welcome" | "goodbye" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [settingsResponse, resourcesResponse] = await Promise.all([
        fetch(`/api/dashboard/${guildId}/welcome`, { cache: "no-store" }),
        fetch(`/api/dashboard/${guildId}/ticket-resources`, { cache: "no-store" }),
      ]);
      const settings = await settingsResponse.json();
      if (!settingsResponse.ok) throw new Error(settings.error || "Could not load message settings.");
      const resources = await resourcesResponse.json();
      if (!resourcesResponse.ok) throw new Error(resources.error || "Could not load server channels.");
      setConfig({
        welcome: { ...defaults.welcome, ...(settings.welcome ?? {}), channelId: settings.welcome?.channelId ?? "" },
        goodbye: { ...defaults.goodbye, ...(settings.goodbye ?? {}), channelId: settings.goodbye?.channelId ?? "" },
      });
      setChannels((resources.channels ?? []).filter((channel: Channel) => channel.type === 0));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load welcome and goodbye settings.");
    } finally {
      setLoading(false);
    }
  }, [guildId]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  function update(type: "welcome" | "goodbye", patch: Partial<MessageSettings>) {
    setConfig((current) => ({ ...current, [type]: { ...current[type], ...patch } }));
    setNotice("");
  }

  function resetSection(type: "welcome" | "goodbye") {
    setConfig((current) => ({ ...current, [type]: { ...defaults[type] } }));
    setNotice("Reset to defaults (save to apply).");
  }

  async function save(type: "welcome" | "goodbye") {
    setSaving(type); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/welcome`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, ...config[type] }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save message settings.");
      setConfig((current) => ({ ...current, [type]: { ...current[type], ...result.settings, channelId: result.settings.channelId ?? "" } }));
      setNotice(type === "welcome" ? "Welcome message settings saved." : "Goodbye message settings saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save message settings.");
    } finally {
      setSaving(null);
    }
  }

  if (loading) return <section className="panel placeholder-panel"><RefreshCw className="servers-spinner" size={22} /><h3>Loading member messages</h3><p>Reading welcome and goodbye settings.</p></section>;

  return (
    <div className="welcome-dashboard-content">
      <div className="section-heading">
        <div><h3>Member messages</h3><p>Configure the messages Chryna sends when members join or leave.</p></div>
        <button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Refresh</button>
      </div>
      {error && <p className="ticket-panel-error"><AlertCircle size={14} /> {error}</p>}
      {notice && <p className="ticket-panel-sync"><CheckCircle2 size={14} /> {notice}</p>}

      {(["welcome", "goodbye"] as const).map((type) => {
        const settings = config[type];
        const title = type === "welcome" ? "Welcome message" : "Goodbye message";
        return (
          <section className="panel welcome-editor" key={type}>
            <div className="panel-heading">
              <div><h3>{title}</h3><p>{type === "welcome" ? "Sent when someone joins the server." : "Sent when someone leaves the server."}</p></div>
              <span className={`ticket-panel-status ${settings.enabled ? "enabled" : "disabled"}`}>{settings.enabled ? "Enabled" : "Disabled"}</span>
            </div>
            <label className="ticket-check"><input type="checkbox" checked={settings.enabled} onChange={(event) => update(type, { enabled: event.target.checked })} /> Enable {type} messages</label>
            <div className="ticket-form-grid">
              <label>Send in<select value={settings.channelId} onChange={(event) => update(type, { channelId: event.target.value })}><option value="">Select a text channel</option>{channels.map((channel) => <option key={channel.id} value={channel.id}>#{channel.name}</option>)}</select></label>
              <label>Embed accent color (optional)<input type="color" value={settings.embedColor || "#6366f1"} onChange={(event) => update(type, { embedColor: event.target.value })} /></label>
              <label className="ticket-form-wide">Embed image URL (optional)<input type="url" value={settings.imageUrl || ""} onChange={(event) => update(type, { imageUrl: event.target.value })} placeholder="https://..." /></label>
              <div className="welcome-variable-help ticket-form-wide"><strong>Available placeholders</strong><p>{variables.map(([token]) => token).join(" · ")}</p></div>
              <label className="ticket-form-wide">Message<textarea rows={5} maxLength={2000} value={settings.message} onChange={(event) => update(type, { message: event.target.value })} /></label>
            </div>
            <div className="welcome-preview" style={{ borderColor: settings.embedColor || undefined }}>
              <div><strong>Preview</strong><small>Example member values</small></div>
              <p>{preview(settings.message) || "Your message preview will appear here."}</p>
              {settings.imageUrl && (
                <img
                  src={settings.imageUrl}
                  alt="Message preview"
                  className="mt-2 max-h-40 rounded-lg object-cover"
                  referrerPolicy="no-referrer"
                />
              )}
            </div>
            <div className="ticket-editor-actions">
              <button type="button" className="subtle-button" onClick={() => resetSection(type)}>Reset</button>
              <button className="primary-button" disabled={saving !== null} onClick={() => void save(type)}><Save size={15} /> {saving === type ? "Saving…" : "Save settings"}</button>
            </div>
          </section>
        );
      })}

      <section className="panel welcome-placeholder-guide">
        <div className="panel-heading"><div><h3>Message placeholders</h3><p>Use these tokens inside either message. Chryna replaces them when the event happens.</p></div><MessageSquare size={18} /></div>
        <div className="welcome-variable-list">{variables.map(([token, description]) => <div key={token}><code>{token}</code><span>{description}</span></div>)}</div>
      </section>
    </div>
  );
}
