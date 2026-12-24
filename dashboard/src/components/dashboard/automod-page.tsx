"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, RefreshCw, Save, ShieldAlert } from "lucide-react";

type Settings = {
  enabled: boolean; deleteMessage: boolean; timeoutSeconds: number; logChannelId: string;
  blockedWords: string[]; blockedDomains: string[]; blockInvites: boolean;
  spam: { enabled: boolean; maxMessages: number; windowSeconds: number; duplicateEnabled: boolean; duplicateLimit: number };
  mentions: { enabled: boolean; max: number };
  caps: { enabled: boolean; minLetters: number; ratio: number };
  emoji: { enabled: boolean; max: number };
  links: { enabled: boolean };
  exemptRoleIds: string[]; exemptChannelIds: string[];
};
type Resource = { id: string; name: string; type?: number };
type Event = { id: number; user_id: string; channel_id: string; rule: string; action: string; created_at: string };
const defaults: Settings = {
  enabled: false, deleteMessage: true, timeoutSeconds: 0, logChannelId: "",
  blockedWords: [], blockedDomains: [], blockInvites: false,
  spam: { enabled: false, maxMessages: 5, windowSeconds: 7, duplicateEnabled: true, duplicateLimit: 3 },
  mentions: { enabled: false, max: 5 }, caps: { enabled: false, minLetters: 12, ratio: 0.75 },
  emoji: { enabled: false, max: 10 }, links: { enabled: false },
  exemptRoleIds: [], exemptChannelIds: [],
};
function parseList(value: string) { return value.split(",").map((item) => item.trim()).filter(Boolean); }
function dateLabel(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString(); }

export default function AutoModPage({ guildId }: { guildId: string }) {
  const [settings, setSettings] = useState<Settings>(defaults);
  const [words, setWords] = useState("");
  const [domains, setDomains] = useState("");
  const [channels, setChannels] = useState<Resource[]>([]);
  const [roles, setRoles] = useState<Resource[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [configResponse, resourcesResponse] = await Promise.all([
        fetch(`/api/dashboard/${guildId}/automod`, { cache: "no-store" }),
        fetch(`/api/dashboard/${guildId}/ticket-resources`, { cache: "no-store" }),
      ]);
      const [config, resources] = await Promise.all([configResponse.json(), resourcesResponse.json()]);
      if (!configResponse.ok) throw new Error(config.error || "Could not load AutoMod settings.");
      if (!resourcesResponse.ok) throw new Error(resources.error || "Could not load server channels and roles.");
      const saved = { ...defaults, ...(config.settings ?? {}),
        spam: { ...defaults.spam, ...(config.settings?.spam ?? {}) },
        mentions: { ...defaults.mentions, ...(config.settings?.mentions ?? {}) },
        caps: { ...defaults.caps, ...(config.settings?.caps ?? {}) },
        emoji: { ...defaults.emoji, ...(config.settings?.emoji ?? {}) },
        links: { ...defaults.links, ...(config.settings?.links ?? {}) },
      };
      setSettings(saved);
      setWords(saved.blockedWords.join(", "));
      setDomains(saved.blockedDomains.join(", "));
      setEvents(config.events ?? []);
      setChannels((resources.channels ?? []).filter((item: Resource) => item.type === 0));
      setRoles(resources.roles ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load AutoMod settings.");
    } finally { setLoading(false); }
  }, [guildId]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
    setNotice("");
  }
  function toggle(label: string, checked: boolean, onChange: (value: boolean) => void) {
    return <label className="automod-toggle"><span>{label}</span><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /></label>;
  }

  async function save() {
    setSaving(true); setError(""); setNotice("");
    try {
      const payload = { ...settings, blockedWords: parseList(words), blockedDomains: parseList(domains) };
      const response = await fetch(`/api/dashboard/${guildId}/automod`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: payload }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save AutoMod settings.");
      setSettings(result.settings);
      setWords(result.settings.blockedWords.join(", "));
      setDomains(result.settings.blockedDomains.join(", "));
      setNotice("AutoMod settings saved. Chryna will apply the rules to new messages.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save AutoMod settings.");
    } finally { setSaving(false); }
  }

  if (loading) return <section className="panel placeholder-panel"><RefreshCw className="servers-spinner" size={22} /><h3>Loading AutoMod</h3><p>Reading moderation rules and recent detections.</p></section>;

  return (
    <div className="automod-dashboard-content">
      <div className="section-heading"><div><h3>Automatic moderation</h3><p>Configure message rules, exemptions and actions enforced by Chryna.</p></div><button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Refresh</button></div>
      {error && <p className="ticket-panel-error"><AlertCircle size={14} /> {error}</p>}
      {notice && <p className="ticket-panel-sync"><CheckCircle2 size={14} /> {notice}</p>}

      <section className="panel automod-card automod-main-card">
        <div className="panel-heading"><div><h3><ShieldAlert size={17} /> AutoMod protection</h3><p>Turn the enforcement engine on or off for this server.</p></div><span className={`automod-status ${settings.enabled ? "active" : ""}`}>{settings.enabled ? "Protection on" : "Disabled"}</span></div>
        {toggle("Enable AutoMod", settings.enabled, (value) => update("enabled", value))}
        <div className="automod-note">Administrators and members with Manage Messages are exempt automatically. You can add more exempt roles and channels below.</div>
      </section>

      <div className="automod-rule-grid">
        <section className="panel automod-card">
          <h3>Spam protection</h3>
          <p>Catch message flooding and repeated messages.</p>
          {toggle("Detect message flooding", settings.spam.enabled, (value) => update("spam", { ...settings.spam, enabled: value }))}
          {toggle("Detect repeated messages", settings.spam.duplicateEnabled, (value) => update("spam", { ...settings.spam, duplicateEnabled: value }))}
          <div className="automod-fields"><label>Messages allowed<input type="number" min="2" max="20" value={settings.spam.maxMessages} onChange={(e) => update("spam", { ...settings.spam, maxMessages: Number(e.target.value) })} /></label><label>Time window (seconds)<input type="number" min="2" max="30" value={settings.spam.windowSeconds} onChange={(e) => update("spam", { ...settings.spam, windowSeconds: Number(e.target.value) })} /></label><label>Duplicate limit<input type="number" min="2" max="10" value={settings.spam.duplicateLimit} onChange={(e) => update("spam", { ...settings.spam, duplicateLimit: Number(e.target.value) })} /></label></div>
        </section>
        <section className="panel automod-card">
          <h3>Mentions and formatting</h3>
          <p>Reduce mention raids, caps spam and emoji flooding.</p>
          {toggle("Excessive mentions", settings.mentions.enabled, (value) => update("mentions", { ...settings.mentions, enabled: value }))}
          <label>Maximum mentions per message<input type="number" min="2" max="20" value={settings.mentions.max} onChange={(e) => update("mentions", { ...settings.mentions, max: Number(e.target.value) })} /></label>
          {toggle("Excessive capital letters", settings.caps.enabled, (value) => update("caps", { ...settings.caps, enabled: value }))}
          <label>Minimum letters before caps check<input type="number" min="5" max="100" value={settings.caps.minLetters} onChange={(e) => update("caps", { ...settings.caps, minLetters: Number(e.target.value) })} /></label>
          {toggle("Emoji spam", settings.emoji.enabled, (value) => update("emoji", { ...settings.emoji, enabled: value }))}
          <label>Maximum emoji per message<input type="number" min="2" max="50" value={settings.emoji.max} onChange={(e) => update("emoji", { ...settings.emoji, max: Number(e.target.value) })} /></label>
        </section>
        <section className="panel automod-card">
          <h3>Links and invites</h3>
          <p>Filter unwanted domains and Discord invite links.</p>
          {toggle("Enable link filtering", settings.links.enabled, (value) => update("links", { enabled: value }))}
          {toggle("Block Discord invite links", settings.blockInvites, (value) => update("blockInvites", value))}
          <label>Blocked domains<input value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="example.com, short.link" /></label>
          <small>Separate domains with commas. Subdomains are included.</small>
        </section>
        <section className="panel automod-card">
          <h3>Blocked words and phrases</h3>
          <p>Messages containing these phrases will be flagged.</p>
          <textarea rows={5} value={words} onChange={(e) => setWords(e.target.value)} placeholder="Enter words or phrases separated by commas" />
          <small>Up to 50 entries. Matching is case-insensitive.</small>
        </section>
      </div>

      <section className="panel automod-card">
        <h3>Actions and logging</h3>
        <p>Choose what Chryna does when a rule is triggered.</p>
        {toggle("Delete violating messages", settings.deleteMessage, (value) => update("deleteMessage", value))}
        <label>Also timeout the member<select value={settings.timeoutSeconds} onChange={(e) => update("timeoutSeconds", Number(e.target.value))}><option value={0}>No timeout</option><option value={60}>1 minute</option><option value={300}>5 minutes</option><option value={600}>10 minutes</option><option value={1800}>30 minutes</option><option value={3600}>1 hour</option></select></label>
        <label>AutoMod log channel<select value={settings.logChannelId} onChange={(e) => update("logChannelId", e.target.value)}><option value="">No log channel</option>{channels.map((item) => <option key={item.id} value={item.id}>#{item.name}</option>)}</select></label>
        <div className="automod-note">Timeouts require Chryna to have the Moderate Members permission and a role higher than the affected member. Message deletion requires Manage Messages.</div>
      </section>

      <section className="panel automod-card">
        <h3>Exemptions</h3>
        <p>Selected roles and channels will bypass AutoMod checks.</p>
        <label>Exempt roles<select multiple value={settings.exemptRoleIds} onChange={(e) => update("exemptRoleIds", Array.from(e.target.selectedOptions, (option) => option.value))}>{roles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Exempt channels<select multiple value={settings.exemptChannelIds} onChange={(e) => update("exemptChannelIds", Array.from(e.target.selectedOptions, (option) => option.value))}>{channels.map((item) => <option key={item.id} value={item.id}>#{item.name}</option>)}</select></label>
        <small>Use Ctrl or Cmd to select multiple entries.</small>
      </section>

      <div className="ticket-editor-actions"><button className="primary-button" disabled={saving} onClick={() => void save()}><Save size={15} /> {saving ? "Saving…" : "Save AutoMod settings"}</button></div>

      <section className="panel automod-card automod-events-card">
        <div className="panel-heading"><div><h3>Recent AutoMod actions</h3><p>Latest 50 detections. Event history is retained for 30 days.</p></div><span className="automod-count">{events.length} events</span></div>
        {!events.length ? <div className="empty-state"><strong>No AutoMod actions yet</strong><span>Detections will appear here when enabled rules catch a message.</span></div> : <div className="ticket-table-wrap"><table className="ticket-table"><thead><tr><th>Rule</th><th>Member</th><th>Channel</th><th>Action</th><th>Date</th></tr></thead><tbody>{events.map((event) => <tr key={event.id}><td>{event.rule}</td><td>{event.user_id}</td><td>{event.channel_id}</td><td>{event.action}</td><td>{dateLabel(event.created_at)}</td></tr>)}</tbody></table></div>}
      </section>
    </div>
  );
}
