"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Code2,
  Copy,
  Edit3,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  Terminal,
  Trash2,
} from "lucide-react";
import { useFeedback } from "@/components/ui/feedback";

type Role = { id: string; name: string };
type Channel = { id: string; name: string; type?: number };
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

const TEMPLATE_VARS = [
  { token: "{user}", hint: "Mentions the user" },
  { token: "{user.id}", hint: "User ID" },
  { token: "{user.tag}", hint: "Username tag" },
  { token: "{server}", hint: "Server name" },
  { token: "{memberCount}", hint: "Member count" },
  { token: "{channel}", hint: "Current channel" },
  { token: "{prefix}", hint: "Server prefix" },
  { token: "{args}", hint: "Command arguments" },
] as const;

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
    .replaceAll("{args}", "hello world");
}

export default function CustomCommandsPage({ guildId }: { guildId: string }) {
  const { confirmAction, notify } = useFeedback();
  const [commands, setCommands] = useState<Command[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [view, setView] = useState<"list" | "editor">("list");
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
        fetch(`/api/dashboard/${guildId}/custom-commands`, { cache: "no-store" }),
        fetch(`/api/dashboard/${guildId}/ticket-resources`, { cache: "no-store" }),
      ]);
      const [data, res] = await Promise.all([a.json().catch(() => ({})), b.json().catch(() => ({}))]);
      if (!a.ok) throw new Error(data.error || "Could not load custom commands.");
      setCommands(Array.isArray(data.commands) ? data.commands : []);
      setLimit(Number(data.limit) || 25);
      setPlan(data.plan === "premium" ? "premium" : "free");
      if (b.ok) {
        setRoles(Array.isArray(res.roles) ? res.roles : []);
        setChannels(
          Array.isArray(res.channels) ? res.channels.filter((c: Channel) => c.type === 0) : [],
        );
      }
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
        (cmd.description || "").toLowerCase().includes(q) ||
        grp.toLowerCase().includes(q)
      );
    });
  }, [commands, search, groupFilter]);

  function patch<K extends keyof Editor>(key: K, value: Editor[K]) {
    setEditor((old) => ({ ...old, [key]: value }));
    setNotice("");
  }

  function openNew() {
    setEditor({ ...blank });
    setError("");
    setNotice("");
    setView("editor");
  }

  function openEdit(row: Command) {
    setEditor(fromRow(row));
    setError("");
    setNotice("");
    setView("editor");
  }

  function cloneCommand(row: Command) {
    const cloned = fromRow(row);
    setEditor({
      ...cloned,
      id: null,
      trigger: `${cloned.trigger}-copy`.slice(0, 32),
      displayName: cloned.displayName ? `${cloned.displayName} (Copy)` : "",
    });
    setError("");
    setNotice("");
    setView("editor");
  }

  function toggleRoleChip(roleId: string) {
    if (editor.roleMode === "required") {
      patch(
        "requiredRoleIds",
        editor.requiredRoleIds.includes(roleId)
          ? editor.requiredRoleIds.filter((id) => id !== roleId)
          : [...editor.requiredRoleIds, roleId],
      );
    } else {
      patch(
        "ignoredRoleIds",
        editor.ignoredRoleIds.includes(roleId)
          ? editor.ignoredRoleIds.filter((id) => id !== roleId)
          : [...editor.ignoredRoleIds, roleId],
      );
    }
  }

  function insertToken(token: string) {
    patch("response", `${editor.response}${token}`.slice(0, 10000));
  }

  async function quickToggleEnabled(row: Command) {
    const d = row.definition || {};
    const action = (d.action || {}) as Record<string, unknown>;
    try {
      const r = await fetch(`/api/dashboard/${guildId}/custom-commands`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: row.id,
          trigger: row.name,
          displayName: row.description || String(d.displayName || ""),
          caseSensitive: d.caseSensitive === true,
          enabled: !row.enabled,
          response: String(d.response || ""),
          group: String(d.group || ""),
          outputErrorAsResponse: d.outputErrorAsResponse !== false,
          redirectErrorChannelId: String(d.redirectErrorChannelId || ""),
          cooldownSeconds: Number(d.cooldownSeconds) || 0,
          requiredRoleIds: Array.isArray(d.requiredRoleIds) ? d.requiredRoleIds : [],
          ignoredRoleIds: Array.isArray(d.ignoredRoleIds) ? d.ignoredRoleIds : [],
          action: { type: action.type || "none", roleId: action.roleId || "" },
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "Could not toggle command.");
      setCommands((prev) =>
        prev.map((c) => (c.id === row.id ? { ...c, enabled: !row.enabled } : c)),
      );
      notify(`${row.name} ${!row.enabled ? "enabled" : "disabled"}.`, "success");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Toggle failed.", "error");
    }
  }

  async function save() {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        id: editor.id,
        trigger: editor.trigger.trim(),
        displayName: editor.displayName.trim(),
        caseSensitive: editor.caseSensitive,
        enabled: editor.enabled,
        response: editor.response,
        group: editor.group.trim(),
        outputErrorAsResponse: editor.outputErrorAsResponse,
        redirectErrorChannelId: editor.redirectErrorChannelId,
        cooldownSeconds: editor.cooldownSeconds,
        requiredRoleIds: editor.roleMode === "required" ? editor.requiredRoleIds : [],
        ignoredRoleIds: editor.roleMode === "ignored" ? editor.ignoredRoleIds : [],
        action: { type: editor.actionType, roleId: editor.actionRoleId },
      };
      const r = await fetch(`/api/dashboard/${guildId}/custom-commands`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "Could not save command.");
      setNotice("Custom command saved and queued for bot sync.");
      notify("Custom command saved.", "success");
      await load();
      setView("list");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save command.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(row: Command) {
    const ok = await confirmAction({
      title: `Delete command "-${row.name}"?`,
      message: "This removes the trigger and response from your server and queues deletion for the bot.",
      confirmLabel: "Delete command",
      danger: true,
    });
    if (!ok) return;
    try {
      const r = await fetch(`/api/dashboard/${guildId}/custom-commands?id=${row.id}`, {
        method: "DELETE",
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Could not delete command.");
      setCommands((old) => old.filter((c) => c.id !== row.id));
      if (editor.id === row.id) {
        setEditor({ ...blank });
        setView("list");
      }
      notify("Custom command deleted.", "success");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete command.");
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] text-sm text-[var(--muted)] backdrop-blur-xl">
        <RefreshCw size={16} className="mr-2 animate-spin" /> Loading custom commands...
      </div>
    );
  }

  const quotaPct = Math.min(100, Math.round((commands.length / Math.max(1, limit)) * 100));
  const activeRoleIds = editor.roleMode === "required" ? editor.requiredRoleIds : editor.ignoredRoleIds;

  return (
    <div className="space-y-5">
      {/* YAGPDB-inspired header bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5 backdrop-blur-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Terminal size={18} className="text-indigo-500" />
            <h2 className="m-0 text-base font-bold text-[var(--foreground)]">
              Custom Commands
            </h2>
            <span className="rounded-md border border-[var(--border)] bg-[var(--glass-subtle-bg)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--muted)]">
              {plan === "premium" ? "Premium" : "Standard"}
            </span>
          </div>
          <p className="m-0 text-xs text-[var(--muted)]">
            Trigger-based commands with variables, role gates, cooldowns, and instant bot sync.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-[140px]">
            <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
              <span>Command slots</span>
              <span className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                {commands.length} / {limit}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all"
                style={{ width: `${quotaPct}%` }}
              />
            </div>
          </div>

          {view === "list" ? (
            <button
              type="button"
              onClick={openNew}
              disabled={commands.length >= limit}
              className="primary-button"
            >
              <Plus size={15} /> Create command
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setView("list")}
              className="subtle-button"
            >
              <ArrowLeft size={14} /> Back to list
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* LIST VIEW (Clean YAGPDB Table Style) */}
      {view === "list" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {groups.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroupFilter(g)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    groupFilter === g
                      ? "border-indigo-500/40 bg-indigo-600 text-white"
                      : "border-[var(--border)] bg-[var(--glass-subtle-bg)] text-[var(--muted)] hover:text-[var(--foreground)]"
                  }`}
                >
                  {g === "all" ? `All (${commands.length})` : g}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <label className="relative flex items-center">
                <Search size={13} className="pointer-events-none absolute left-2.5 text-[var(--muted)]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search trigger, name, group..."
                  className="w-56 rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] py-1.5 pl-8 pr-3 text-xs text-[var(--foreground)] focus:outline-none"
                />
              </label>
              <button
                type="button"
                onClick={() => void load()}
                className="icon-button"
                title="Refresh commands"
                aria-label="Refresh commands"
              >
                <RefreshCw size={14} />
              </button>
            </div>
          </div>

          <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] backdrop-blur-xl">
            {filteredCommands.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] text-indigo-500">
                  <Code2 size={22} />
                </div>
                <h3 className="mt-4 text-sm font-bold text-[var(--foreground)]">
                  {commands.length === 0 ? "No custom commands yet" : "No matching commands"}
                </h3>
                <p className="mt-1 max-w-sm text-xs text-[var(--muted)]">
                  {commands.length === 0
                    ? "Build YAGPDB-style custom commands with triggers, variables, role restrictions, and automatic role actions."
                    : "Try clearing your search or switching group filter."}
                </p>
                {commands.length === 0 && (
                  <button type="button" onClick={openNew} className="primary-button mt-4">
                    <Plus size={14} /> Create your first command
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--glass-subtle-bg)] text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                      <th className="px-4 py-3">ID</th>
                      <th className="px-4 py-3">Trigger</th>
                      <th className="px-4 py-3">Group</th>
                      <th className="px-4 py-3">Restrictions</th>
                      <th className="px-4 py-3">Cooldown</th>
                      <th className="px-4 py-3">Runs</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {filteredCommands.map((row) => {
                      const d = row.definition || {};
                      const grp = String(d.group || "").trim();
                      const req = Array.isArray(d.requiredRoleIds) ? d.requiredRoleIds.length : 0;
                      const ign = Array.isArray(d.ignoredRoleIds) ? d.ignoredRoleIds.length : 0;
                      const cd = Number(d.cooldownSeconds) || 0;
                      return (
                        <tr
                          key={row.id}
                          className="transition-colors hover:bg-[var(--glass-subtle-bg)]"
                        >
                          <td className="px-4 py-3 font-mono text-[11px] text-[var(--muted)] tabular-nums">
                            #{row.id}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <code className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                                -{row.name}
                              </code>
                              <span className="truncate text-[var(--muted)]">
                                {row.description || "Command trigger"}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {grp ? (
                              <span className="rounded-md border border-[var(--border)] bg-[var(--glass-surface)] px-2 py-0.5 text-[11px] text-[var(--foreground)]">
                                {grp}
                              </span>
                            ) : (
                              <span className="text-[var(--muted)]">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-[var(--muted)]">
                            {req > 0
                              ? `Requires ${req} role${req > 1 ? "s" : ""}`
                              : ign > 0
                                ? `Ignores ${ign} role${ign > 1 ? "s" : ""}`
                                : "Everyone"}
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-[var(--muted)]">
                            {cd > 0 ? `${cd}s` : "None"}
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-[var(--foreground)]">
                            {row.run_count || 0}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => void quickToggleEnabled(row)}
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide transition-colors ${
                                row.enabled
                                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : "border-[var(--border)] bg-[var(--glass-surface)] text-[var(--muted)]"
                              }`}
                            >
                              {row.enabled ? "Enabled" : "Disabled"}
                            </button>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openEdit(row)}
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--glass-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--foreground)] hover:border-indigo-500/40 hover:text-indigo-600"
                              >
                                <Edit3 size={12} /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => cloneCommand(row)}
                                title="Clone command"
                                aria-label={`Clone ${row.name}`}
                                className="rounded-md border border-[var(--border)] bg-[var(--glass-surface)] p-1.5 text-[var(--muted)] hover:text-[var(--foreground)]"
                              >
                                <Copy size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => void remove(row)}
                                title="Delete command"
                                aria-label={`Delete ${row.name}`}
                                className="rounded-md border border-rose-500/25 bg-rose-500/10 p-1.5 text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        /* EDITOR VIEW (YAGPDB-Style Split Workspace) */
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left: Structured Command Editor */}
          <div className="space-y-5 lg:col-span-8">
            {/* Trigger Card */}
            <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5 backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                <h3 className="m-0 text-sm font-bold text-[var(--foreground)]">
                  {editor.id ? `Edit Custom Command #${editor.id}` : "Create Custom Command"}
                </h3>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
                  <input
                    type="checkbox"
                    checked={editor.enabled}
                    onChange={(e) => patch("enabled", e.target.checked)}
                    className="h-4 w-4 accent-indigo-600"
                  />
                  Enabled
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
                  Trigger Type
                  <select
                    value="command"
                    disabled
                    className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs text-[var(--foreground)] opacity-80"
                  >
                    <option value="command">Command (prefix + trigger)</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
                  Trigger (letters, numbers, _ or -)
                  <div className="flex overflow-hidden rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)]">
                    <span className="flex items-center border-r border-[var(--border)] bg-[var(--glass-subtle-bg)] px-2.5 font-mono text-xs text-[var(--muted)]">
                      prefix
                    </span>
                    <input
                      value={editor.trigger}
                      onChange={(e) => patch("trigger", e.target.value)}
                      maxLength={32}
                      placeholder="rules"
                      className="w-full bg-transparent px-3 py-2 font-mono text-xs text-[var(--foreground)] focus:outline-none"
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
                  Name / Description (optional)
                  <input
                    value={editor.displayName}
                    onChange={(e) => patch("displayName", e.target.value)}
                    maxLength={100}
                    placeholder="Shows server rules"
                    className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs text-[var(--foreground)] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
                  Group (optional)
                  <input
                    value={editor.group}
                    onChange={(e) => patch("group", e.target.value)}
                    maxLength={60}
                    placeholder="Utility, Fun, Moderation..."
                    className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs text-[var(--foreground)] focus:outline-none"
                  />
                </label>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--muted)]">
                <input
                  type="checkbox"
                  checked={editor.caseSensitive}
                  onChange={(e) => patch("caseSensitive", e.target.checked)}
                  className="accent-indigo-600"
                />
                Case sensitive trigger matching
              </label>
            </section>

            {/* Response Card */}
            <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5 backdrop-blur-xl">
              <div className="flex items-center justify-between">
                <h3 className="m-0 text-sm font-bold text-[var(--foreground)]">Response</h3>
                <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                  {editor.response.length} / 10000
                </span>
              </div>

              <textarea
                rows={9}
                value={editor.response}
                onChange={(e) => patch("response", e.target.value)}
                maxLength={10000}
                placeholder="Hello {user}! Welcome to {server} ({memberCount} members)."
                className="w-full rounded-xl border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] p-3.5 font-mono text-xs leading-relaxed text-[var(--foreground)] focus:border-indigo-500/50 focus:outline-none"
              />

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-medium text-[var(--muted)]">Insert:</span>
                {TEMPLATE_VARS.map((v) => (
                  <button
                    key={v.token}
                    type="button"
                    title={v.hint}
                    onClick={() => insertToken(v.token)}
                    className="rounded-md border border-[var(--border)] bg-[var(--glass-subtle-bg)] px-2 py-1 font-mono text-[11px] text-indigo-700 transition-colors hover:border-indigo-500/40 hover:bg-indigo-500/10 dark:text-indigo-300"
                  >
                    {v.token}
                  </button>
                ))}
              </div>
            </section>

            {/* Restrictions, Cooldown & Actions Card */}
            <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5 backdrop-blur-xl">
              <div className="flex items-center gap-2 border-b border-[var(--border)] pb-3">
                <Shield size={15} className="text-indigo-500" />
                <h3 className="m-0 text-sm font-bold text-[var(--foreground)]">
                  Restrictions, Cooldown &amp; Role Action
                </h3>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
                  Cooldown (seconds)
                  <input
                    type="number"
                    min={0}
                    max={3600}
                    value={editor.cooldownSeconds}
                    onChange={(e) => patch("cooldownSeconds", Math.max(0, Math.min(3600, Number(e.target.value) || 0)))}
                    className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 font-mono text-xs text-[var(--foreground)]"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
                  Redirect errors to channel
                  <select
                    value={editor.redirectErrorChannelId}
                    onChange={(e) => patch("redirectErrorChannelId", e.target.value)}
                    className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs text-[var(--foreground)]"
                  >
                    <option value="">Command channel (default)</option>
                    {channels.map((ch) => (
                      <option key={ch.id} value={ch.id}>#{ch.name}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--muted)]">
                <input
                  type="checkbox"
                  checked={editor.outputErrorAsResponse}
                  onChange={(e) => patch("outputErrorAsResponse", e.target.checked)}
                  className="accent-indigo-600"
                />
                Output errors directly as a command response
              </label>

              <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--foreground)]">Role permissions</span>
                  <div className="flex gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => patch("roleMode", "required")}
                      className={`rounded-md border px-2.5 py-1 font-medium ${
                        editor.roleMode === "required"
                          ? "border-indigo-500/40 bg-indigo-600 text-white"
                          : "border-[var(--border)] bg-[var(--glass-surface)] text-[var(--muted)]"
                      }`}
                    >
                      Require role
                    </button>
                    <button
                      type="button"
                      onClick={() => patch("roleMode", "ignored")}
                      className={`rounded-md border px-2.5 py-1 font-medium ${
                        editor.roleMode === "ignored"
                          ? "border-rose-500/40 bg-rose-600 text-white"
                          : "border-[var(--border)] bg-[var(--glass-surface)] text-[var(--muted)]"
                      }`}
                    >
                      Ignore role
                    </button>
                  </div>
                </div>
                {roles.length === 0 ? (
                  <p className="m-0 text-[11px] text-[var(--muted)]">
                    Connect Discord bot token to load server roles. Leave empty to allow everyone.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {roles.map((r) => {
                      const picked = activeRoleIds.includes(r.id);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => toggleRoleChip(r.id)}
                          className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            picked
                              ? editor.roleMode === "required"
                                ? "border-indigo-500/40 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                                : "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              : "border-[var(--border)] bg-[var(--glass-surface)] text-[var(--muted)] hover:text-[var(--foreground)]"
                          }`}
                        >
                          @{r.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
                  Optional role action
                  <select
                    value={editor.actionType}
                    onChange={(e) => patch("actionType", e.target.value as Editor["actionType"])}
                    className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs text-[var(--foreground)]"
                  >
                    <option value="none">No role action</option>
                    <option value="add_role">Give role to user</option>
                    <option value="remove_role">Remove role from user</option>
                  </select>
                </label>

                {editor.actionType !== "none" && (
                  <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
                    Target role
                    <select
                      value={editor.actionRoleId}
                      onChange={(e) => patch("actionRoleId", e.target.value)}
                      className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs text-[var(--foreground)]"
                    >
                      <option value="">Choose a role...</option>
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>@{r.name}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </section>

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {editor.id ? (
                <button
                  type="button"
                  onClick={() => {
                    const found = commands.find((c) => c.id === editor.id);
                    if (found) void remove(found);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
                >
                  <Trash2 size={14} /> Delete command
                </button>
              ) : (
                <div />
              )}
              <div className="flex gap-2">
                <button type="button" onClick={() => setView("list")} className="subtle-button">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving}
                  className="primary-button"
                >
                  <Save size={14} /> {saving ? "Saving..." : "Save command"}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Live Discord Preview & Info */}
          <aside className="space-y-4 lg:col-span-4">
            <div className="sticky top-20 space-y-4">
              <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5 backdrop-blur-xl">
                <h4 className="m-0 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                  Live Discord Preview
                </h4>
                <div className="mt-3 rounded-xl border border-[var(--border)] bg-[#2b2d31] p-4 text-xs text-slate-100">
                  <div className="mb-2 flex items-center gap-2 text-[11px] text-slate-300">
                    <span className="font-semibold text-white">Member</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
                      -{editor.trigger || "trigger"}
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white">
                      <Bot size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-white">Chryna</span>
                        <span className="rounded bg-indigo-500 px-1 py-0.5 text-[9px] font-bold uppercase leading-none text-white">
                          APP
                        </span>
                        <span className="text-[10px] text-slate-400">Today</span>
                      </div>
                      <p className="m-0 mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-200">
                        {editor.response.trim()
                          ? previewResponse(editor.response)
                          : "Type a response on the left to preview how Chryna replies in Discord."}
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5 backdrop-blur-xl">
                <h4 className="m-0 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                  Quick Variable Reference
                </h4>
                <div className="mt-3 space-y-1.5 text-[11px]">
                  {TEMPLATE_VARS.map((v) => (
                    <div key={v.token} className="flex items-center justify-between gap-2">
                      <code className="font-mono text-indigo-600 dark:text-indigo-400">
                        {v.token}
                      </code>
                      <span className="text-[var(--muted)]">{v.hint}</span>
                    </div>
                  ))}
                </div>
              </section>

              {editor.id && (() => {
                const row = commands.find((c) => c.id === editor.id);
                if (!row) return null;
                return (
                  <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5 text-xs backdrop-blur-xl">
                    <h4 className="m-0 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                      Stats
                    </h4>
                    <div className="mt-3 space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-[var(--muted)]">Total runs</span>
                        <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                          {row.run_count || 0}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--muted)]">Last run</span>
                        <span className="text-[var(--foreground)]">
                          {row.last_run_at ? new Date(row.last_run_at).toLocaleDateString() : "Never"}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--muted)]">Last error</span>
                        <span className="truncate text-[var(--foreground)]">{row.last_error || "None"}</span>
                      </div>
                    </div>
                  </section>
                );
              })()}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
