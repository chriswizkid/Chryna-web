"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Code2, Plus, RefreshCw, Save, Search, Trash2 } from "lucide-react";
import { useFeedback } from "@/components/ui/feedback";

type Role = { id: string; name: string };
type Channel = { id: string; name: string };
type Command = {
  id: number;
  name: string;
  description: string | null;
  definition: Record<string, unknown>;
  enabled: boolean;
  run_count: number;
  last_run_at: string | null;
  last_error: string | null;
};
type Editor = {
  id: number | null;
  trigger: string;
  displayName: string;
  caseSensitive: boolean;
  enabled: boolean;
  response: string;
  group: string;
  outputErrorAsResponse: boolean;
  redirectErrorChannelId: string;
  requiredRoleIds: string[];
  ignoredRoleIds: string[];
  roleMode: "required" | "ignored";
  cooldownSeconds: number;
  actionType: "none" | "add_role" | "remove_role";
  actionRoleId: string;
};

const blank: Editor = {
  id: null,
  trigger: "",
  displayName: "",
  caseSensitive: false,
  enabled: true,
  response: "",
  group: "",
  outputErrorAsResponse: true,
  redirectErrorChannelId: "",
  requiredRoleIds: [],
  ignoredRoleIds: [],
  roleMode: "required",
  cooldownSeconds: 0,
  actionType: "none",
  actionRoleId: "",
};

function fromRow(row: Command): Editor {
  const d = row.definition || {};
  const required = Array.isArray(d.requiredRoleIds) ? d.requiredRoleIds.map(String) : [];
  const ignored = Array.isArray(d.ignoredRoleIds) ? d.ignoredRoleIds.map(String) : [];
  const action = (d.action || {}) as Record<string, unknown>;
  return {
    id: row.id,
    trigger: row.name,
    displayName: row.description || String(d.displayName || ""),
    caseSensitive: d.caseSensitive === true,
    enabled: row.enabled,
    response: String(d.response || ""),
    group: String(d.group || ""),
    outputErrorAsResponse: d.outputErrorAsResponse !== false,
    redirectErrorChannelId: String(d.redirectErrorChannelId || d.redirectChannelId || ""),
    requiredRoleIds: required,
    ignoredRoleIds: ignored,
    roleMode: ignored.length ? "ignored" : "required",
    cooldownSeconds: Number(d.cooldownSeconds) || 0,
    actionType: ["add_role", "remove_role"].includes(String(action.type))
      ? (action.type as Editor["actionType"])
      : "none",
    actionRoleId: String(action.roleId || ""),
  };
}

function previewResponse(raw: string) {
  return raw
    .replaceAll("{user}", "@Member")
    .replaceAll("{user.id}", "123456789012345678")
    .replaceAll("{user.tag}", "Member#0001")
    .replaceAll("{server}", "Your Server")
    .replaceAll("{memberCount}", "128")
    .replaceAll("{channel}", "#general")
    .replaceAll("{prefix}", "-")
    .replaceAll("{args}", "example");
}

export default function CustomCommandsPage({ guildId }: { guildId: string }) {
  const { confirmAction, notify } = useFeedback();
  const [commands, setCommands] = useState<Command[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [editor, setEditor] = useState<Editor>(blank);
  const [limit, setLimit] = useState(25);
  const [plan, setPlan] = useState("free");
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [a, b] = await Promise.all([
        fetch("/api/dashboard/" + guildId + "/custom-commands", { cache: "no-store" }),
        fetch("/api/dashboard/" + guildId + "/ticket-resources", { cache: "no-store" }),
      ]);
      const [data, res] = await Promise.all([a.json(), b.json()]);
      if (!a.ok) throw new Error(data.error || "Could not load custom commands.");
      if (!b.ok) throw new Error(res.error || "Could not load roles and channels.");
      setCommands(data.commands || []);
      setLimit(data.limit || 25);
      setPlan(data.plan || "free");
      setRoles(res.roles || []);
      setChannels((res.channels || []).filter((c: Channel & { type?: number }) => c.type === 0));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load custom commands.");
    } finally {
      setLoading(false);
    }
  }, [guildId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const groups = useMemo(() => {
    const set = new Set<string>();
    commands.forEach((cmd) => {
      const g = String(cmd.definition?.group || "").trim();
      if (g) set.add(g);
    });
    return ["all", ...Array.from(set).sort()];
  }, [commands]);

  const filteredCommands = useMemo(() => {
    const q = search.trim().toLowerCase();
    return commands.filter((cmd) => {
      const grp = String(cmd.definition?.group || "").trim();
      if (groupFilter !== "all" && grp !== groupFilter) return false;
      if (!q) return true;
      return (
        cmd.name.toLowerCase().includes(q) ||
        (cmd.description || "").toLowerCase().includes(q)
      );
    });
  }, [commands, search, groupFilter]);

  function patch<K extends keyof Editor>(key: K, value: Editor[K]) {
    setEditor((old) => ({ ...old, [key]: value }));
    setNotice("");
  }
  function edit(row: Command) {
    setEditor(fromRow(row));
    setError("");
    setNotice("");
  }
  function newCommand() {
    setEditor({ ...blank });
    setError("");
    setNotice("");
  }

  async function save() {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        id: editor.id,
        trigger: editor.trigger,
        displayName: editor.displayName,
        caseSensitive: editor.caseSensitive,
        enabled: editor.enabled,
        response: editor.response,
        group: editor.group,
        outputErrorAsResponse: editor.outputErrorAsResponse,
        redirectErrorChannelId: editor.redirectErrorChannelId,
        cooldownSeconds: editor.cooldownSeconds,
        requiredRoleIds: editor.roleMode === "required" ? editor.requiredRoleIds : [],
        ignoredRoleIds: editor.roleMode === "ignored" ? editor.ignoredRoleIds : [],
        action: { type: editor.actionType, roleId: editor.actionRoleId },
      };
      const r = await fetch("/api/dashboard/" + guildId + "/custom-commands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not save command.");
      setNotice("Custom command saved.");
      notify("Custom command saved.", "success");
      await load();
      const row = commands.find((c) => c.id === editor.id);
      if (!row) newCommand();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save command.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: number) {
    const ok = await confirmAction({
      title: "Delete this custom command?",
      message: "This removes the trigger and response from your server immediately.",
      confirmLabel: "Delete command",
      danger: true,
    });
    if (!ok) return;
    try {
      const r = await fetch("/api/dashboard/" + guildId + "/custom-commands?id=" + id, {
        method: "DELETE",
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not delete command.");
      setCommands((old) => old.filter((c) => c.id !== id));
      if (editor.id === id) newCommand();
      setNotice("Custom command deleted.");
      notify("Custom command deleted.", "success");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete command.");
    }
  }

  if (loading) {
    return (
      <section className="panel placeholder-panel">
        <RefreshCw size={20} className="servers-spinner" />
        <h3>Loading custom commands</h3>
      </section>
    );
  }

  const selected = editor.roleMode === "required" ? editor.requiredRoleIds : editor.ignoredRoleIds;
  const setSelected = (ids: string[]) =>
    editor.roleMode === "required" ? patch("requiredRoleIds", ids) : patch("ignoredRoleIds", ids);

  return (
    <div className="custom-commands-content">
      <div className="section-heading">
        <div>
          <h3>Custom commands</h3>
          <p>Create server-specific commands with safe text responses and optional role actions.</p>
        </div>
        <div className="custom-command-counter font-mono tabular-nums">
          {commands.length}/{limit} · {plan === "premium" ? "Premium" : "Normal"}
        </div>
      </div>
      {error && <p className="ticket-panel-error"><AlertCircle size={14} />{error}</p>}
      {notice && <p className="ticket-panel-sync"><CheckCircle2 size={14} />{notice}</p>}
      <div className="custom-command-layout">
        <section className="panel custom-command-list">
          <div className="panel-heading">
            <div>
              <h3>Your commands</h3>
              <p>Choose a command to edit it.</p>
            </div>
            <button className="subtle-button" onClick={newCommand}>
              <Plus size={15} /> New
            </button>
          </div>
          <label className="flex items-center gap-2 rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-2.5 py-1.5 text-xs">
            <Search size={13} className="text-[var(--muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search triggers..."
              className="w-full bg-transparent text-[var(--foreground)] outline-none placeholder:text-[var(--muted)]"
            />
          </label>
          {groups.length > 1 && (
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
            >
              {groups.map((g) => (
                <option key={g} value={g}>{g === "all" ? "All groups" : g}</option>
              ))}
            </select>
          )}
          {filteredCommands.length === 0 ? (
            <div className="empty-state">
              <Code2 size={22} />
              <strong>No custom commands found</strong>
              <span>Create your first command on the right.</span>
            </div>
          ) : (
            filteredCommands.map((row) => (
              <div
                className={"custom-command-row " + (editor.id === row.id ? "selected" : "")}
                key={row.id}
              >
                <button onClick={() => edit(row)}>
                  <strong>{row.description || row.name}</strong>
                  <code>-{row.name}</code>
                  <small>{row.enabled ? "Enabled" : "Disabled"} · {row.run_count || 0} runs</small>
                </button>
                <button className="icon-button danger" title="Delete command" onClick={() => void remove(row.id)}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))
          )}
        </section>

        <section className="panel custom-command-editor">
          <div className="panel-heading">
            <div>
              <h3>{editor.id ? "Editing custom command" : "New custom command"}</h3>
              <p>Command editor</p>
            </div>
            <Code2 size={18} />
          </div>
          <label>Trigger type<select value="command" disabled><option value="command">Command</option></select></label>
          <small>Runs when the server prefix and trigger are typed, e.g. -fun.</small>
          <label>Trigger<input value={editor.trigger} onChange={(e) => patch("trigger", e.target.value)} maxLength={32} placeholder="fun" /></label>
          <label className="inline-toggle"><input type="checkbox" checked={editor.caseSensitive} onChange={(e) => patch("caseSensitive", e.target.checked)} /> Case sensitive?</label>
          <label>Name (optional)<input value={editor.displayName} onChange={(e) => patch("displayName", e.target.value)} maxLength={100} placeholder="A friendly name for this command" /></label>
          <label className="inline-toggle"><input type="checkbox" checked={editor.enabled} onChange={(e) => patch("enabled", e.target.checked)} /> Command enabled?</label>
          <label>Response ({editor.response.length}/10000)<textarea rows={8} value={editor.response} onChange={(e) => patch("response", e.target.value)} maxLength={10000} placeholder="Hello {user}! Welcome to {server}." /></label>
          <div className="template-help">Variables: <code>{"{user}"}</code> <code>{"{user.id}"}</code> <code>{"{user.tag}"}</code> <code>{"{server}"}</code> <code>{"{memberCount}"}</code> <code>{"{channel}"}</code> <code>{"{prefix}"}</code> <code>{"{args}"}</code></div>
          {editor.response.trim() && (
            <div className="welcome-preview">
              <div><strong>Response preview</strong><small>Example values</small></div>
              <p>{previewResponse(editor.response)}</p>
            </div>
          )}
          <label>Custom command group<input value={editor.group} onChange={(e) => patch("group", e.target.value)} maxLength={60} placeholder="None" /></label>
          <label className="inline-toggle"><input type="checkbox" checked={editor.outputErrorAsResponse} onChange={(e) => patch("outputErrorAsResponse", e.target.checked)} /> Output errors as a command response</label>
          <label>Redirect errors to selected channel<select value={editor.redirectErrorChannelId} onChange={(e) => patch("redirectErrorChannelId", e.target.value)}><option value="">None — respond in the command channel</option>{channels.map((ch) => <option key={ch.id} value={ch.id}>#{ch.name}</option>)}</select></label>
          <label>Cooldown (seconds)<input type="number" min={0} max={3600} value={editor.cooldownSeconds} onChange={(e) => patch("cooldownSeconds", Number(e.target.value))} /></label>
          <div className="role-restrictions"><strong>Role restrictions</strong><div className="inline-options"><label><input type="radio" checked={editor.roleMode === "required"} onChange={() => patch("roleMode", "required")} /> Require at least one selected role</label><label><input type="radio" checked={editor.roleMode === "ignored"} onChange={() => patch("roleMode", "ignored")} /> Ignore selected roles</label></div><select multiple size={5} value={selected} onChange={(e) => setSelected(Array.from(e.target.selectedOptions).map((o) => o.value))}>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></div>
          <div className="role-restrictions"><strong>Optional role action</strong><p>Grant or remove a configured role from the person who runs this command.</p><select value={editor.actionType} onChange={(e) => patch("actionType", e.target.value as Editor["actionType"])}><option value="none">No role action</option><option value="add_role">Add role to command user</option><option value="remove_role">Remove role from command user</option></select>{editor.actionType !== "none" && <select value={editor.actionRoleId} onChange={(e) => patch("actionRoleId", e.target.value)}><option value="">Choose role</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select>}</div>
          {editor.id && (() => {
            const row = commands.find((c) => c.id === editor.id);
            return row ? (
              <div className="custom-command-stats">
                <span>Run count: {row.run_count || 0}</span>
                <span>Last run: {row.last_run_at ? new Date(row.last_run_at).toLocaleString() : "Never"}</span>
                <span>Last error: {row.last_error || "None"}</span>
              </div>
            ) : null;
          })()}
          <button className="primary-button" onClick={() => void save()} disabled={saving}>
            <Save size={15} />{saving ? "Saving…" : "Save command"}
          </button>
        </section>
      </div>
    </div>
  );
}
