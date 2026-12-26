"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle, CheckCircle2, Clock3, Plus, RefreshCw, Save, Settings2,
  Ticket, Trash2, X,
} from "lucide-react";

type Channel = { id: string; name: string; type: number; parent_id: string | null };
type Role = { id: string; name: string };
type Question = { label: string; style: "short" | "paragraph"; required: boolean; maxLength: number; placeholder?: string };
type TicketPanel = {
  panel_id: string; name: string; mode: "single" | "multiple" | "selective";
  panel_channel_id: string | null; log_channel_id: string | null; title: string;
  description: string; color: number; enabled: boolean; settings: Record<string, unknown>;
  transcript_enabled: boolean; transcript_channel_mode: "existing" | "create" | "none";
  transcript_channel_id: string | null; last_synced_at: string | null; sync_error: string | null;
};
type TicketType = {
  ticket_type_id: string; panel_id: string; type_key: string; label: string; description: string;
  emoji: string | null; button_style: "primary" | "secondary" | "success" | "danger";
  category_id: string | null; requirements: Record<string, unknown>; questions: Question[];
  access_role_ids: string[]; mention_role_ids: string[]; permission_mode: "access" | "access_mention";
  enabled: boolean; sort_order: number;
};
type TicketRecord = {
  id: string; ticket_number: number; channel_id: string | null; creator_id: string;
  status: string; assigned_staff_id: string | null; created_at: string;
  closed_at: string | null; close_reason: string | null;
};
type TranscriptRecord = { ticket_id: string; ticket_number: number; channel_id: string; message_count: number; created_at: string; file_name: string | null; created_by: string | null };
type TicketResponse = { panels: TicketPanel[]; types: TicketType[]; tickets: TicketRecord[]; transcripts: TranscriptRecord[]; access?: { canManageGuild: boolean; canManageBot: boolean } };
type PanelDraft = {
  panel_id?: string; name: string; mode: TicketPanel["mode"]; panel_channel_id: string;
  log_channel_id: string; title: string; description: string; color: string; enabled: boolean;
  transcript_enabled: boolean; transcript_channel_mode: TicketPanel["transcript_channel_mode"];
  transcript_channel_id: string; settings: Record<string, unknown>;
};
type TypeDraft = {
  ticket_type_id?: string; panel_id: string; type_key: string; label: string; description: string;
  emoji: string; button_style: TicketType["button_style"]; category_id: string;
  requirements: string; questions: Question[]; access_role_ids: string[];
  mention_role_ids: string[]; permission_mode: TicketType["permission_mode"];
  enabled: boolean; sort_order: number;
};

const emptyPanel = (): PanelDraft => ({
  name: "Support", mode: "selective", panel_channel_id: "", log_channel_id: "",
  title: "Contact Support", description: "Select the option that best matches what you need help with.",
  color: "#8174f2", enabled: true, transcript_enabled: false,
  transcript_channel_mode: "none", transcript_channel_id: "", settings: { showTypeDescriptions: true },
});
const emptyType = (panelId: string): TypeDraft => ({
  panel_id: panelId, type_key: "general-support", label: "General Support",
  description: "Ask a question or get help from the team.", emoji: "", button_style: "primary",
  category_id: "", requirements: "", questions: [], access_role_ids: [],
  mention_role_ids: [], permission_mode: "access", enabled: true, sort_order: 0,
});
function dateLabel(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}
function asColor(value: number) {
  return `#${Math.max(0, Math.min(0xffffff, Number(value) || 0x8174f2)).toString(16).padStart(6, "0")}`;
}
function toPanelDraft(panel: TicketPanel): PanelDraft {
  return {
    panel_id: panel.panel_id, name: panel.name, mode: panel.mode,
    panel_channel_id: panel.panel_channel_id ?? "", log_channel_id: panel.log_channel_id ?? "",
    title: panel.title, description: panel.description, color: asColor(panel.color),
    enabled: panel.enabled, transcript_enabled: panel.transcript_enabled,
    transcript_channel_mode: panel.transcript_channel_mode,
    transcript_channel_id: panel.transcript_channel_id ?? "", settings: panel.settings ?? {},
  };
}
function toTypeDraft(type: TicketType): TypeDraft {
  const req = type.requirements && typeof type.requirements === "object"
    ? String(type.requirements.text ?? type.requirements.description ?? "") : String(type.requirements ?? "");
  return {
    ticket_type_id: type.ticket_type_id, panel_id: type.panel_id, type_key: type.type_key,
    label: type.label, description: type.description ?? "", emoji: type.emoji ?? "",
    button_style: type.button_style ?? "primary", category_id: type.category_id ?? "",
    requirements: req, questions: Array.isArray(type.questions) ? type.questions.map((question) => ({
      label: question.label ?? "", style: question.style === "paragraph" ? "paragraph" : "short",
      required: question.required !== false, maxLength: Number(question.maxLength) || 500,
      ...(question.placeholder ? { placeholder: question.placeholder } : {}),
    })) : [],
    access_role_ids: type.access_role_ids ?? [], mention_role_ids: type.mention_role_ids ?? [],
    permission_mode: type.permission_mode ?? "access", enabled: type.enabled,
    sort_order: type.sort_order ?? 0,
  };
}

export default function TicketsPage({ guildId }: { guildId: string }) {
  const router = useRouter();
  const [data, setData] = useState<TicketResponse | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [panelDraft, setPanelDraft] = useState<PanelDraft | null>(null);
  const [typeDraft, setTypeDraft] = useState<TypeDraft | null>(null);

  const load = useCallback(async () => {
    try {
      const [ticketResponse, resourceResponse] = await Promise.all([
        fetch(`/api/dashboard/${guildId}/tickets`, { cache: "no-store" }),
        fetch(`/api/dashboard/${guildId}/ticket-resources`, { cache: "no-store" }),
      ]);
      const result = await ticketResponse.json();
      if (!ticketResponse.ok) {
        if (result.code === "SESSION_REFRESH_REQUIRED") {
          router.push(`/api/auth/refresh?returnTo=${encodeURIComponent(`/dashboard?server=${guildId}`)}`);
          return;
        }
        throw new Error(result.error || "Could not load ticket settings.");
      }
      const resourceResult = await resourceResponse.json();
      if (!resourceResponse.ok) throw new Error(resourceResult.error || "Could not load server channels and roles.");
      setData(result as TicketResponse);
      setChannels(resourceResult.channels ?? []);
      setRoles(resourceResult.roles ?? []);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load ticket settings.");
    } finally {
      setLoading(false);
    }
  }, [guildId, router]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const typesByPanel = useMemo(() => {
    const grouped = new Map<string, TicketType[]>();
    for (const type of data?.types ?? []) {
      const current = grouped.get(type.panel_id) ?? [];
      current.push(type);
      grouped.set(type.panel_id, current);
    }
    return grouped;
  }, [data]);
  const canManage = data?.access?.canManageGuild === true || data?.access?.canManageBot === true;
  const textChannels = channels.filter((channel) => channel.type === 0);
  const categories = channels.filter((channel) => channel.type === 4);

  async function mutate(payload: Record<string, unknown>) {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/tickets/settings`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save ticket settings.");
      setNotice("Saved. Chryna will sync the Discord panel shortly.");
      setPanelDraft(null); setTypeDraft(null);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save ticket settings.");
    } finally { setSaving(false); }
  }

  async function removePanel(panel: TicketPanel) {
    if (!window.confirm(`Delete the “${panel.name}” panel? This cannot be undone.`)) return;
    await mutate({ action: "panel.delete", panel_id: panel.panel_id });
  }
  async function removeType(type: TicketType) {
    if (!window.confirm(`Delete the “${type.label}” ticket type?`)) return;
    await mutate({ action: "type.delete", panel_id: type.panel_id, ticket_type_id: type.ticket_type_id });
  }
  function toggleRole(field: "access_role_ids" | "mention_role_ids", id: string) {
    if (!typeDraft) return;
    const current = typeDraft[field];
    setTypeDraft({ ...typeDraft, [field]: current.includes(id) ? current.filter((item) => item !== id) : [...current, id] });
  }

  if (loading) return <section className="panel placeholder-panel"><RefreshCw className="servers-spinner" size={22} /><h3>Loading ticket data</h3><p>Reading ticket settings and Discord resources.</p></section>;
  if (error && !data) return <section className="panel placeholder-panel"><AlertCircle size={24} /><h3>Ticket data unavailable</h3><p>{error}</p><button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Retry</button></section>;

  return (
    <div className="ticket-dashboard-content">
      <div className="section-heading">
        <div><h3>Ticket panels</h3><p>Changes save to the shared database and sync to Discord automatically.</p></div>
        <div className="ticket-toolbar">
          <button className="subtle-button" onClick={() => { setLoading(true); void load(); }}><RefreshCw size={15} /> Refresh</button>
          {canManage && <button className="primary-button" onClick={() => setPanelDraft(emptyPanel())}><Plus size={15} /> Create panel</button>}
        </div>
      </div>
      {error && <p className="ticket-panel-error"><AlertCircle size={14} /> {error}</p>}
      {notice && <p className="ticket-panel-sync"><CheckCircle2 size={14} /> {notice}</p>}

      {panelDraft && (
        <section className="panel ticket-editor">
          <div className="panel-heading"><div><h3>{panelDraft.panel_id ? "Edit ticket panel" : "Create ticket panel"}</h3><p>Choose where the panel is posted and configure transcript delivery.</p></div><button className="icon-button" onClick={() => setPanelDraft(null)} aria-label="Close editor"><X size={18} /></button></div>
          <div className="ticket-form-grid">
            <label>Panel name<input value={panelDraft.name} maxLength={80} onChange={(e) => setPanelDraft({ ...panelDraft, name: e.target.value })} /></label>
            <label>Panel mode<select value={panelDraft.mode} onChange={(e) => setPanelDraft({ ...panelDraft, mode: e.target.value as PanelDraft["mode"] })}><option value="single">Single</option><option value="multiple">Multiple</option><option value="selective">Selective</option></select></label>
            <label>Post panel in<select value={panelDraft.panel_channel_id} onChange={(e) => setPanelDraft({ ...panelDraft, panel_channel_id: e.target.value })}><option value="">Select a text channel</option>{textChannels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}</select></label>
            <label>Ticket log channel (optional)<select value={panelDraft.log_channel_id} onChange={(e) => setPanelDraft({ ...panelDraft, log_channel_id: e.target.value })}><option value="">None</option>{textChannels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}</select></label>
            <label>Panel title<input value={panelDraft.title} maxLength={256} onChange={(e) => setPanelDraft({ ...panelDraft, title: e.target.value })} /></label>
            <label>Panel colour<input type="color" value={panelDraft.color} onChange={(e) => setPanelDraft({ ...panelDraft, color: e.target.value })} /></label>
            <label className="ticket-form-wide">Panel description<textarea rows={3} value={panelDraft.description} maxLength={4000} onChange={(e) => setPanelDraft({ ...panelDraft, description: e.target.value })} /></label>
          </div>
          <div className="ticket-editor-section">
            <h4>Panel display options</h4>
            <label className="ticket-check"><input type="checkbox" checked={panelDraft.settings.showTypeDescriptions !== false} onChange={(e) => setPanelDraft({ ...panelDraft, settings: { ...panelDraft.settings, showTypeDescriptions: e.target.checked } })} /> Show ticket type descriptions in the embed</label>
            <div className="ticket-form-grid">
              <label>Single mode button label<input value={String(panelDraft.settings.buttonLabel ?? "Create Ticket")} maxLength={80} onChange={(e) => setPanelDraft({ ...panelDraft, settings: { ...panelDraft.settings, buttonLabel: e.target.value } })} /></label>
              <label>Selective mode placeholder<input value={String(panelDraft.settings.selectPlaceholder ?? "Select a ticket type")} maxLength={150} onChange={(e) => setPanelDraft({ ...panelDraft, settings: { ...panelDraft.settings, selectPlaceholder: e.target.value } })} /></label>
            </div>
          </div>
          <div className="ticket-editor-section">
            <h4>Transcript settings</h4>
            <label className="ticket-check"><input type="checkbox" checked={panelDraft.transcript_enabled} onChange={(e) => setPanelDraft({ ...panelDraft, transcript_enabled: e.target.checked })} /> Generate and deliver transcripts when a ticket is closed</label>
            <div className="ticket-form-grid">
              <label>Transcript destination<select value={panelDraft.transcript_channel_mode} onChange={(e) => setPanelDraft({ ...panelDraft, transcript_channel_mode: e.target.value as PanelDraft["transcript_channel_mode"], transcript_channel_id: "" })}><option value="none">None (DM the closer only)</option><option value="existing">Use an existing channel</option><option value="create">Create a private channel</option></select></label>
              {panelDraft.transcript_channel_mode === "existing" && <label>Destination channel<select value={panelDraft.transcript_channel_id} onChange={(e) => setPanelDraft({ ...panelDraft, transcript_channel_id: e.target.value })}><option value="">Select a channel</option>{textChannels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}</select></label>}
            </div>
            <small>Transcript files are retained for 7 days. “Create a private channel” lets Chryna create and manage the destination.</small>
          </div>
          <label className="ticket-check"><input type="checkbox" checked={panelDraft.enabled} onChange={(e) => setPanelDraft({ ...panelDraft, enabled: e.target.checked })} /> Panel enabled</label>
          <div className="ticket-editor-actions">
            <button className="subtle-button" onClick={() => setPanelDraft(null)}>Cancel</button>
            <button className="primary-button" disabled={saving} onClick={() => void mutate({
              action: panelDraft.panel_id ? "panel.update" : "panel.create",
              ...panelDraft, color: Number.parseInt(panelDraft.color.replace("#", ""), 16),
              transcript_channel_id: panelDraft.transcript_channel_mode === "existing" ? panelDraft.transcript_channel_id : null,
              createStarterType: true,
            })}><Save size={15} /> {saving ? "Saving…" : "Save panel"}</button>
          </div>
        </section>
      )}

      {typeDraft && (
        <section className="panel ticket-editor">
          <div className="panel-heading"><div><h3>{typeDraft.ticket_type_id ? "Edit ticket type" : "Add ticket type"}</h3><p>Configure the ticket button, staff access, requirements and up to 12 questions.</p></div><button className="icon-button" onClick={() => setTypeDraft(null)} aria-label="Close editor"><X size={18} /></button></div>
          {!typeDraft.ticket_type_id && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-[var(--muted)]">Quick presets:</span>
              {[
                { key: "general-support", label: "General Support", desc: "Ask a question or get help from the staff team.", req: "" },
                { key: "custom-role", label: "Custom Role", desc: "Request a custom server role.", req: "Requires 2+ active server boosts." },
                { key: "host-giveaway", label: "Host Giveaway", desc: "Apply to host a community giveaway.", req: "List prize details and duration." },
                { key: "giveaway-prize-claim", label: "Giveaway Prize Claim", desc: "Claim a prize from a completed giveaway.", req: "Provide winning message link or giveaway ID." },
                { key: "content-creator", label: "Content Creator", desc: "Apply for the Content Creator role.", req: "400+ subscribers/followers, active uploads, include channel link." },
                { key: "pro-player", label: "Pro Player", desc: "Apply for the Pro Player role.", req: "Diamond 1+ rank (or staff exception)." },
              ].map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => setTypeDraft({ ...typeDraft, type_key: preset.key, label: preset.label, description: preset.desc, requirements: preset.req })}
                  className="rounded-md border border-[var(--border)] bg-[var(--glass-subtle-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--foreground)] hover:border-indigo-500/40"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}
          <div className="ticket-form-grid">
            <label>Type name<input value={typeDraft.label} maxLength={80} onChange={(e) => setTypeDraft({ ...typeDraft, label: e.target.value, type_key: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 35) })} /></label>
            <label>Type key<input value={typeDraft.type_key} maxLength={35} onChange={(e) => setTypeDraft({ ...typeDraft, type_key: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 35) })} /></label>
            <label>Emoji (optional)<input value={typeDraft.emoji} maxLength={20} onChange={(e) => setTypeDraft({ ...typeDraft, emoji: e.target.value })} /></label>
            <label>Button style<select value={typeDraft.button_style} onChange={(e) => setTypeDraft({ ...typeDraft, button_style: e.target.value as TypeDraft["button_style"] })}><option value="primary">Primary</option><option value="secondary">Secondary</option><option value="success">Success</option><option value="danger">Danger</option></select></label>
            <label className="ticket-form-wide">Description<textarea rows={2} value={typeDraft.description} maxLength={1000} onChange={(e) => setTypeDraft({ ...typeDraft, description: e.target.value })} /></label>
            <label>Ticket category<select value={typeDraft.category_id} onChange={(e) => setTypeDraft({ ...typeDraft, category_id: e.target.value })}><option value="">No category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label>Display order<input type="number" min={0} max={10000} value={typeDraft.sort_order} onChange={(e) => setTypeDraft({ ...typeDraft, sort_order: Number(e.target.value) })} /></label>
            <label className="ticket-form-wide">Requirements (shown before opening)<textarea rows={3} value={typeDraft.requirements} maxLength={1500} onChange={(e) => setTypeDraft({ ...typeDraft, requirements: e.target.value })} placeholder="Optional eligibility rules or instructions…" /></label>
          </div>
          <div className="ticket-editor-section">
            <h4>Staff access and mentions</h4>
            <label>Permission mode<select value={typeDraft.permission_mode} onChange={(e) => setTypeDraft({ ...typeDraft, permission_mode: e.target.value as TypeDraft["permission_mode"] })}><option value="access">Access only</option><option value="access_mention">Access + Mention</option></select></label>
            <p className="ticket-editor-help">Access roles can view and reply in the ticket. Mention roles are pinged when a ticket opens. Mention-only access is not supported.</p>
            <div className="ticket-role-columns">
              <div><strong>Access roles</strong>{roles.length ? roles.map((role) => <label className="ticket-check" key={role.id}><input type="checkbox" checked={typeDraft.access_role_ids.includes(role.id)} onChange={() => toggleRole("access_role_ids", role.id)} /> {role.name}</label>) : <small>No roles available.</small>}</div>
              {typeDraft.permission_mode === "access_mention" && <div><strong>Mention roles</strong>{roles.length ? roles.map((role) => <label className="ticket-check" key={role.id}><input type="checkbox" checked={typeDraft.mention_role_ids.includes(role.id)} onChange={() => toggleRole("mention_role_ids", role.id)} /> {role.name}</label>) : <small>No roles available.</small>}</div>}
            </div>
          </div>
          <div className="ticket-editor-section">
            <div className="panel-heading"><div><h4>Opening questions ({typeDraft.questions.length}/12)</h4><p>Questions are shown to the member before the ticket channel is created.</p></div><button className="subtle-button" disabled={typeDraft.questions.length >= 12} onClick={() => setTypeDraft({ ...typeDraft, questions: [...typeDraft.questions, { label: "", style: "short", required: true, maxLength: 500 }] })}><Plus size={14} /> Add question</button></div>
            {typeDraft.questions.map((question, index) => (
              <div className="ticket-question-editor" key={index}>
                <label>Question {index + 1}<input value={question.label} maxLength={45} onChange={(e) => setTypeDraft({ ...typeDraft, questions: typeDraft.questions.map((q, i) => i === index ? { ...q, label: e.target.value } : q) })} /></label>
                <label>Answer style<select value={question.style} onChange={(e) => setTypeDraft({ ...typeDraft, questions: typeDraft.questions.map((q, i) => i === index ? { ...q, style: e.target.value as Question["style"] } : q) })}><option value="short">Short answer</option><option value="paragraph">Paragraph</option></select></label>
                <label>Placeholder<input value={question.placeholder ?? ""} maxLength={100} onChange={(e) => setTypeDraft({ ...typeDraft, questions: typeDraft.questions.map((q, i) => i === index ? { ...q, placeholder: e.target.value } : q) })} /></label>
                <label className="ticket-check"><input type="checkbox" checked={question.required} onChange={(e) => setTypeDraft({ ...typeDraft, questions: typeDraft.questions.map((q, i) => i === index ? { ...q, required: e.target.checked } : q) })} /> Required</label>
                <button className="icon-button danger" onClick={() => setTypeDraft({ ...typeDraft, questions: typeDraft.questions.filter((_, i) => i !== index) })} aria-label="Remove question"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
          <label className="ticket-check"><input type="checkbox" checked={typeDraft.enabled} onChange={(e) => setTypeDraft({ ...typeDraft, enabled: e.target.checked })} /> Ticket type enabled</label>
          <div className="ticket-editor-actions">
            <button className="subtle-button" onClick={() => setTypeDraft(null)}>Cancel</button>
            <button className="primary-button" disabled={saving} onClick={() => void mutate({
              action: typeDraft.ticket_type_id ? "type.update" : "type.create",
              ...typeDraft,
              requirements: typeDraft.requirements ? { text: typeDraft.requirements } : {},
            })}><Save size={15} /> {saving ? "Saving…" : "Save ticket type"}</button>
          </div>
        </section>
      )}

      {!data?.panels.length && !panelDraft ? (
        <section className="panel empty-state"><div className="empty-icon"><Ticket size={23} /></div><strong>No ticket panels configured</strong><span>Create the first panel to start accepting support requests.</span></section>
      ) : (
        <div className="ticket-panels-grid">
          {data?.panels.map((panel) => {
            const panelTypes = typesByPanel.get(panel.panel_id) ?? [];
            return <article className="panel ticket-panel-card" key={panel.panel_id}>
              <div className="panel-heading"><div><h3>{panel.name}</h3><p>{panel.title}</p></div><span className={`ticket-panel-status ${panel.enabled ? "enabled" : "disabled"}`}>{panel.enabled ? "Enabled" : "Disabled"}</span></div>
              <div className="ticket-panel-meta"><span>Mode: {panel.mode}</span><span>{panelTypes.length} ticket types</span><span>Transcripts: {panel.transcript_enabled ? `On (${panel.transcript_channel_mode})` : "Off"}</span></div>
              {panel.sync_error ? <p className="ticket-panel-error"><AlertCircle size={14} /> {panel.sync_error}</p> : <p className="ticket-panel-sync"><CheckCircle2 size={14} /> Last synced: {dateLabel(panel.last_synced_at)}</p>}
              <div className="ticket-type-list">{panelTypes.map((type) => <div className="ticket-type-row" key={type.ticket_type_id}><span>{type.emoji ? `${type.emoji} ` : ""}{type.label}</span><small>{type.enabled ? "Enabled" : "Disabled"} · {(type.questions ?? []).length} questions</small>{canManage && <div className="ticket-row-actions"><button className="text-button" onClick={() => setTypeDraft(toTypeDraft(type))}>Edit</button><button className="text-button danger" onClick={() => void removeType(type)}>Delete</button></div>}</div>)}</div>
              {canManage && <div className="ticket-editor-actions"><button className="subtle-button" onClick={() => setPanelDraft(toPanelDraft(panel))}><Settings2 size={14} /> Edit panel</button><button className="subtle-button" onClick={() => setTypeDraft(emptyType(panel.panel_id))}><Plus size={14} /> Add type</button><button className="text-button danger" onClick={() => void removePanel(panel)}>Delete</button></div>}
            </article>;
          })}
        </div>
      )}

      <div className="section-heading ticket-history-heading"><div><h3>Recent tickets</h3><p>Latest 50 requests for this server.</p></div><span className="ticket-history-count"><Clock3 size={14} /> {data?.tickets.length ?? 0} records</span></div>
      <section className="panel ticket-history-panel">
        {!data?.tickets.length ? <div className="empty-state"><div className="empty-icon"><Ticket size={23} /></div><strong>No tickets yet</strong><span>New support requests will appear here.</span></div> : <div className="ticket-table-wrap"><table className="ticket-table"><thead><tr><th>Ticket</th><th>Member</th><th>Status</th><th>Opened</th><th>Assigned staff</th></tr></thead><tbody>{data.tickets.map((ticket) => <tr key={ticket.id}><td>#{ticket.ticket_number}</td><td>{ticket.creator_id}</td><td><span className={`ticket-record-status ${ticket.status === "open" ? "open" : "closed"}`}>{ticket.status}</span></td><td>{dateLabel(ticket.created_at)}</td><td>{ticket.assigned_staff_id ?? "Unclaimed"}</td></tr>)}</tbody></table></div>}
      </section>

      <div className="section-heading ticket-history-heading"><div><h3>Ticket transcripts</h3><p>Transcript files are available for 7 days after a ticket is closed.</p></div><span className="ticket-history-count">{data?.transcripts?.length ?? 0} available</span></div>
      <section className="panel ticket-history-panel">
        {!data?.transcripts?.length ? <div className="empty-state"><div className="empty-icon"><Ticket size={23} /></div><strong>No available transcripts</strong><span>Enable transcripts in a panel&apos;s settings to generate them when tickets close.</span></div> : <div className="ticket-table-wrap"><table className="ticket-table"><thead><tr><th>Ticket</th><th>Generated</th><th>Messages</th><th>Closed by</th><th>File</th></tr></thead><tbody>{data.transcripts.map((transcript) => <tr key={transcript.ticket_id}><td>#{transcript.ticket_number}</td><td>{dateLabel(transcript.created_at)}</td><td>{transcript.message_count}</td><td>{transcript.created_by ?? "—"}</td><td><a className="text-button" href={`/api/dashboard/${guildId}/tickets/transcripts/${transcript.ticket_id}`}>Download TXT</a></td></tr>)}</tbody></table></div>}
      </section>
    </div>
  );
}
