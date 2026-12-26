"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  AtSign,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Edit3,
  Eye,
  Hash,
  MessageSquareText,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Reply,
  Scale,
  Search,
  Send,
  Settings2,
  Shield,
  ShieldCheck,
  SmilePlus,
  Star,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useFeedback } from "@/components/ui/feedback";

type RoleTier = "owner" | "admin" | "manager" | "staff" | "viewer";
type Priority = "normal" | "important" | "urgent" | "resolved";

type ChatChannel = {
  id: string;
  slug: string;
  name: string;
  topic: string;
  category: "general" | "incidents" | "appeals" | "ops" | "custom";
  is_default: boolean;
  is_archived: boolean;
  unread_count: number;
  last_message_at: string | null;
};

type Reaction = {
  emoji: string;
  count: number;
  reacted: boolean;
};

type ChatMessage = {
  id: string;
  channel_id: string;
  author_id: string;
  author_name: string;
  author_avatar: string | null;
  author_role: string;
  author_role_tier: RoleTier;
  content: string;
  priority: Priority;
  reply_to: {
    id: string;
    author_name: string;
    author_role: string;
    author_role_tier: RoleTier;
    content: string;
  } | null;
  is_pinned: boolean;
  pinned_by: string | null;
  pinned_at: string | null;
  edited_at: string | null;
  discord_relay_status: "skipped" | "sent" | "failed" | "pending_sync";
  created_at: string;
  reactions: Reaction[];
};

type RosterMember = {
  user_id: string;
  display_name: string;
  avatar?: string | null;
  role_label: string;
  role_tier: RoleTier;
  is_self: boolean;
  last_seen_at: string | null;
};

type ChatSettings = {
  relay_enabled: boolean;
  relay_urgent_only: boolean;
  relay_channel_id: string | null;
  relay_webhook_id: string | null;
  slow_mode_seconds: number;
  allow_staff_pin: boolean;
};

type MeInfo = {
  id: string;
  name: string;
  avatar: string | null;
  roleLabel: string;
  roleTier: RoleTier;
  canModerateChat: boolean;
  canManageChannels: boolean;
  canPinMessages: boolean;
};

const QUICK_REACTIONS = ["👍", "✅", "⚠️", "👀", "🔥", "❤️"] as const;

const ROLE_STYLES: Record<RoleTier, string> = {
  owner:
    "bg-amber-500/15 text-amber-700 border-amber-500/35 dark:bg-amber-400/15 dark:text-amber-300 dark:border-amber-400/30",
  admin:
    "bg-rose-500/15 text-rose-700 border-rose-500/35 dark:bg-rose-400/15 dark:text-rose-300 dark:border-rose-400/30",
  manager:
    "bg-indigo-500/15 text-indigo-700 border-indigo-500/35 dark:bg-indigo-400/15 dark:text-indigo-300 dark:border-indigo-400/30",
  staff:
    "bg-emerald-500/15 text-emerald-700 border-emerald-500/35 dark:bg-emerald-400/15 dark:text-emerald-300 dark:border-emerald-400/30",
  viewer:
    "bg-slate-500/15 text-slate-700 border-slate-500/30 dark:bg-slate-400/15 dark:text-slate-300 dark:border-slate-400/25",
};

const PRIORITY_STYLES: Record<Priority, { label: string; badge: string; border: string }> = {
  normal: { label: "Normal", badge: "", border: "" },
  important: {
    label: "Important",
    badge: "bg-indigo-500/15 text-indigo-700 border-indigo-500/30 dark:text-indigo-300",
    border: "border-l-2 border-l-indigo-500 pl-3",
  },
  urgent: {
    label: "Urgent",
    badge: "bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-300",
    border: "border-l-2 border-l-rose-500 bg-rose-500/[0.04] pl-3",
  },
  resolved: {
    label: "Resolved",
    badge: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300",
    border: "border-l-2 border-l-emerald-500/70 pl-3",
  },
};

function RoleBadge({ label, tier }: { label: string; tier: RoleTier }) {
  const Icon =
    tier === "owner"
      ? Crown
      : tier === "admin"
        ? ShieldCheck
        : tier === "manager"
          ? Star
          : tier === "viewer"
            ? Eye
            : Shield;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide leading-none ${ROLE_STYLES[tier] ?? ROLE_STYLES.staff}`}
    >
      <Icon size={10} className="shrink-0" />
      <span>{label}</span>
    </span>
  );
}

function ChannelIcon({ category, size = 15 }: { category: ChatChannel["category"]; size?: number }) {
  if (category === "incidents") return <AlertTriangle size={size} className="shrink-0 text-rose-500" />;
  if (category === "appeals") return <Scale size={size} className="shrink-0 text-amber-500" />;
  if (category === "ops") return <Bot size={size} className="shrink-0 text-indigo-500" />;
  if (category === "custom") return <MessageSquareText size={size} className="shrink-0 opacity-75" />;
  return <Hash size={size} className="shrink-0 opacity-75" />;
}

function AvatarCircle({
  userId,
  name,
  avatar,
  size = 36,
}: {
  userId: string;
  name: string;
  avatar?: string | null;
  size?: number;
}) {
  if (avatar && /^\d{17,20}$/.test(userId)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`https://cdn.discordapp.com/avatars/${userId}/${avatar}.png?size=64`}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-full border border-[var(--border)] object-cover"
      />
    );
  }
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  return (
    <div
      style={{ width: size, height: size }}
      className="flex shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-indigo-600/15 text-xs font-bold text-indigo-700 dark:text-indigo-300"
    >
      {initial}
    </div>
  );
}

/** Safe text renderer that highlights @mentions without raw HTML injection. */
function renderMessageText(text: string) {
  const parts = text.split(/(@[a-zA-Z0-9_.-]{2,32})/g);
  return parts.map((part, idx) =>
    part.startsWith("@") ? (
      <span
        key={idx}
        className="rounded bg-indigo-500/15 px-1 font-medium text-indigo-700 dark:text-indigo-300"
      >
        {part}
      </span>
    ) : (
      <span key={idx}>{part}</span>
    ),
  );
}

function formatTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDay(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

export default function StaffChatPage({ guildId }: { guildId: string }) {
  const { notify, confirmAction } = useFeedback();

  const [loading, setLoading] = useState(true);
  const [databaseMode, setDatabaseMode] = useState<"mock" | "postgres">("mock");
  const [databaseReason, setDatabaseReason] = useState<string>("");
  const [botApiConfigured, setBotApiConfigured] = useState(false);
  const [me, setMe] = useState<MeInfo | null>(null);
  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [settings, setSettings] = useState<ChatSettings>({
    relay_enabled: false,
    relay_urgent_only: true,
    relay_channel_id: null,
    relay_webhook_id: null,
    slow_mode_seconds: 0,
    allow_staff_pin: true,
  });

  const [activeChannelId, setActiveChannelId] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pinnedCount, setPinnedCount] = useState(0);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<"" | Priority>("");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [showRoster, setShowRoster] = useState(true);
  const [mobilePane, setMobilePane] = useState<"chat" | "channels" | "roster">("chat");

  const [composer, setComposer] = useState("");
  const [composerPriority, setComposerPriority] = useState<Priority>("normal");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [showMentions, setShowMentions] = useState(false);
  const [pickerMessageId, setPickerMessageId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  const [showNewChannel, setShowNewChannel] = useState(false);
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelTopic, setNewChannelTopic] = useState("");
  const [newChannelCategory, setNewChannelCategory] = useState<ChatChannel["category"]>("custom");
  const [creatingChannel, setCreatingChannel] = useState(false);

  const [showSettings, setShowSettings] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<ChatSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastIdRef = useRef<number>(0);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) ?? null,
    [channels, activeChannelId],
  );

  const markChannelRead = useCallback(
    async (channelId: string, lastMsgId: string) => {
      if (databaseMode !== "postgres") return;
      const numericId = Number(lastMsgId);
      if (!Number.isSafeInteger(numericId) || numericId < 1) return;
      setChannels((prev) =>
        prev.map((ch) => (ch.id === channelId ? { ...ch, unread_count: 0 } : ch)),
      );
      try {
        await fetch(`/api/v1/guild/${guildId}/staff-chat/read`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channelId, lastReadMessageId: numericId }),
        });
      } catch {
        // Non-fatal read cursor update
      }
    },
    [databaseMode, guildId],
  );

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/staff-chat`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to load Staff Chat.");
      setDatabaseMode(data.databaseMode === "postgres" ? "postgres" : "mock");
      setDatabaseReason(typeof data.databaseReason === "string" ? data.databaseReason : "");
      setBotApiConfigured(Boolean(data.botApiConfigured));
      setMe(data.me ?? null);
      const list: ChatChannel[] = Array.isArray(data.channels) ? data.channels : [];
      setChannels(list);
      setRoster(Array.isArray(data.roster) ? data.roster : []);
      if (data.settings) {
        setSettings(data.settings);
        setSettingsDraft(data.settings);
      }
      setActiveChannelId((prev) =>
        prev && list.some((c) => c.id === prev) ? prev : list[0]?.id ?? "",
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not load Staff Chat.", "error");
    } finally {
      setLoading(false);
    }
  }, [guildId, notify]);

  const loadMessages = useCallback(
    async (channelId: string, opts?: { silent?: boolean; after?: number }) => {
      if (!channelId || databaseMode !== "postgres") {
        setMessages([]);
        setPinnedCount(0);
        return;
      }
      if (!opts?.silent && !opts?.after) setLoadingMessages(true);
      if (opts?.silent) setRefreshing(true);
      try {
        const params = new URLSearchParams({ channelId, limit: "80" });
        if (opts?.after && opts.after > 0) {
          params.set("after", String(opts.after));
        } else {
          if (searchQuery.trim()) params.set("q", searchQuery.trim());
          if (pinnedOnly) params.set("pinned", "true");
          if (priorityFilter) params.set("priority", priorityFilter);
        }
        const res = await fetch(`/api/v1/guild/${guildId}/staff-chat/messages?${params}`, {
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Unable to load messages.");
        const incoming: ChatMessage[] = Array.isArray(data.messages) ? data.messages : [];
        setPinnedCount(Number(data.pinnedCount ?? 0));

        if (opts?.after && opts.after > 0) {
          if (incoming.length > 0) {
            setMessages((prev) => {
              const seen = new Set(prev.map((m) => m.id));
              const merged = [...prev];
              for (const m of incoming) {
                if (!seen.has(m.id)) merged.push(m);
              }
              return merged;
            });
            const newest = incoming[incoming.length - 1];
            lastIdRef.current = Math.max(lastIdRef.current, Number(newest.id) || 0);
            void markChannelRead(channelId, newest.id);
            setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
          }
        } else {
          setMessages(incoming);
          if (incoming.length > 0) {
            const newest = incoming[incoming.length - 1];
            lastIdRef.current = Number(newest.id) || 0;
            if (!searchQuery.trim() && !pinnedOnly && !priorityFilter) {
              void markChannelRead(channelId, newest.id);
            }
          } else {
            lastIdRef.current = 0;
          }
        }
      } catch (err) {
        if (!opts?.silent) {
          notify(err instanceof Error ? err.message : "Could not load messages.", "error");
        }
      } finally {
        setLoadingMessages(false);
        setRefreshing(false);
      }
    },
    [databaseMode, guildId, markChannelRead, notify, pinnedOnly, priorityFilter, searchQuery],
  );

  useEffect(() => {
    void Promise.resolve().then(loadBootstrap);
  }, [loadBootstrap]);

  useEffect(() => {
    if (!activeChannelId || databaseMode !== "postgres") return;
    void Promise.resolve().then(() => loadMessages(activeChannelId));
  }, [activeChannelId, databaseMode, loadMessages]);

  // Adaptive incremental sync while tab is visible (cursor-based, zero fake messages)
  useEffect(() => {
    if (!activeChannelId || databaseMode !== "postgres" || searchQuery.trim() || pinnedOnly || priorityFilter) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void loadMessages(activeChannelId, { silent: true, after: lastIdRef.current });
    }, 6_000);
    return () => window.clearInterval(timer);
  }, [activeChannelId, databaseMode, loadMessages, pinnedOnly, priorityFilter, searchQuery]);

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeChannelId || !composer.trim() || sending) return;
    if (databaseMode !== "postgres") {
      notify(databaseReason || "PostgreSQL is not connected in this deployment yet. Check DATABASE_URL in Cloudflare.", "info");
      return;
    }
    setSending(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/staff-chat/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: activeChannelId,
          content: composer.trim(),
          priority: composerPriority,
          replyToId: replyTo?.id ?? null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not send message.");
      const created: ChatMessage = data.message;
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      lastIdRef.current = Math.max(lastIdRef.current, Number(created.id) || 0);
      setComposer("");
      setComposerPriority("normal");
      setReplyTo(null);
      setShowMentions(false);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to send message.", "error");
    } finally {
      setSending(false);
    }
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    setPickerMessageId(null);
    if (databaseMode !== "postgres") return;
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/staff-chat/reactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: Number(messageId), emoji }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not update reaction.");
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, reactions: data.reactions ?? [] } : m)),
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Reaction failed.", "error");
    }
  };

  const handleTogglePin = async (msg: ChatMessage) => {
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/staff-chat/messages`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: Number(msg.id), isPinned: !msg.is_pinned }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not update pin.");
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, is_pinned: !msg.is_pinned } : m)),
      );
      setPinnedCount((prev) => (msg.is_pinned ? Math.max(0, prev - 1) : prev + 1));
      notify(msg.is_pinned ? "Message unpinned." : "Message pinned.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Pin action failed.", "error");
    }
  };

  const handleSetPriority = async (msg: ChatMessage, priority: Priority) => {
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/staff-chat/messages`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: Number(msg.id), priority }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not update status.");
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, priority } : m)));
      notify(`Marked as ${priority}.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Status update failed.", "error");
    }
  };

  const handleSaveEdit = async (messageId: string) => {
    const trimmed = editingText.trim();
    if (!trimmed) return;
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/staff-chat/messages`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: Number(messageId), content: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not edit message.");
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, content: trimmed, edited_at: data.message?.edited_at ?? new Date().toISOString() }
            : m,
        ),
      );
      setEditingId(null);
      setEditingText("");
      notify("Message updated.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Edit failed.", "error");
    }
  };

  const handleDelete = async (msg: ChatMessage) => {
    const ok = await confirmAction({
      title: "Delete this staff message?",
      message: "This removes the message from Staff Chat and logs the deletion in the audit trail.",
      confirmLabel: "Delete message",
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(
        `/api/v1/guild/${guildId}/staff-chat/messages?messageId=${encodeURIComponent(msg.id)}`,
        { method: "DELETE" },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not delete message.");
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      if (msg.is_pinned) setPinnedCount((prev) => Math.max(0, prev - 1));
      notify("Message deleted.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Delete failed.", "error");
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelName.trim()) return;
    setCreatingChannel(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/staff-chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newChannelName.trim(),
          topic: newChannelTopic.trim(),
          category: newChannelCategory,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not create channel.");
      setChannels((prev) => [...prev, data.channel]);
      setActiveChannelId(data.channel.id);
      setNewChannelName("");
      setNewChannelTopic("");
      setShowNewChannel(false);
      setMobilePane("chat");
      notify(`Created #${data.channel.name}.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Channel creation failed.", "error");
    } finally {
      setCreatingChannel(false);
    }
  };

  const handleArchiveChannel = async (ch: ChatChannel) => {
    const ok = await confirmAction({
      title: `Archive #${ch.name}?`,
      message: "The channel will be hidden from Staff Chat. Default channels cannot be archived.",
      confirmLabel: "Archive channel",
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/staff-chat`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId: ch.id, isArchived: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not archive channel.");
      const next = channels.filter((c) => c.id !== ch.id);
      setChannels(next);
      if (activeChannelId === ch.id) setActiveChannelId(next[0]?.id ?? "");
      notify(`Archived #${ch.name}.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Archive failed.", "error");
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/staff-chat`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          relayEnabled: settingsDraft.relay_enabled,
          relayUrgentOnly: settingsDraft.relay_urgent_only,
          relayChannelId: settingsDraft.relay_channel_id ?? "",
          slowModeSeconds: settingsDraft.slow_mode_seconds,
          allowStaffPin: settingsDraft.allow_staff_pin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save settings.");
      setSettings(data.settings);
      setShowSettings(false);
      notify("Staff Chat settings saved.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Settings save failed.", "error");
    } finally {
      setSavingSettings(false);
    }
  };

  const insertMention = (displayName: string) => {
    const clean = displayName.replace(/\s+/g, "_").slice(0, 28);
    setComposer((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}@${clean} `);
    setShowMentions(false);
    setMobilePane("chat");
    textareaRef.current?.focus();
  };

  const copyMessage = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied message text.", "success");
    } catch {
      notify("Clipboard copy unavailable.", "error");
    }
  };

  if (loading) {
    return (
      <div className="flex h-[560px] items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] text-sm text-[var(--muted)] backdrop-blur-xl">
        Loading Staff Chat workspace...
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Mobile pane switcher */}
      <div className="flex gap-2 lg:hidden">
        {(["channels", "chat", "roster"] as const).map((pane) => (
          <button
            key={pane}
            type="button"
            onClick={() => setMobilePane(pane)}
            className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-semibold capitalize ${
              mobilePane === pane
                ? "border-indigo-500/40 bg-indigo-600 text-white"
                : "border-[var(--border)] bg-[var(--glass-subtle-bg)] text-[var(--muted)]"
            }`}
          >
            {pane === "roster" ? `Staff (${roster.length})` : pane}
          </button>
        ))}
      </div>

      {/* Main 3-column Staff Chat workspace */}
      <div className="flex h-[min(74vh,760px)] min-h-[540px] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] shadow-lg backdrop-blur-xl">
        {/* LEFT SIDEBAR: Channels */}
        <aside
          className={`${
            mobilePane === "channels" ? "flex w-full" : "hidden lg:flex lg:w-[244px]"
          } shrink-0 flex-col border-r border-[var(--border)] bg-[var(--glass-subtle-bg)]`}
        >
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <div className="flex items-center gap-2">
              <Shield size={15} className="text-indigo-500" />
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--foreground)]">
                Staff Channels
              </span>
            </div>
            <div className="flex items-center gap-1">
              {me?.canManageChannels && databaseMode === "postgres" && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowNewChannel((v) => !v)}
                    title="New channel"
                    aria-label="New channel"
                    className="rounded-md p-1 text-[var(--muted)] hover:bg-[var(--glass-surface)] hover:text-[var(--foreground)]"
                  >
                    <Plus size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsDraft(settings);
                      setShowSettings((v) => !v);
                    }}
                    title="Staff Chat settings"
                    aria-label="Staff Chat settings"
                    className="rounded-md p-1 text-[var(--muted)] hover:bg-[var(--glass-surface)] hover:text-[var(--foreground)]"
                  >
                    <Settings2 size={15} />
                  </button>
                </>
              )}
            </div>
          </div>

          {showNewChannel && (
            <form
              onSubmit={handleCreateChannel}
              className="space-y-2 border-b border-[var(--border)] bg-[var(--glass-surface)] p-3"
            >
              <input
                value={newChannelName}
                onChange={(e) => setNewChannelName(e.target.value)}
                placeholder="channel-name"
                maxLength={32}
                required
                className="w-full rounded-md border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
              />
              <input
                value={newChannelTopic}
                onChange={(e) => setNewChannelTopic(e.target.value)}
                placeholder="Short topic (optional)"
                maxLength={200}
                className="w-full rounded-md border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-2.5 py-1.5 text-xs text-[var(--foreground)]"
              />
              <div className="flex items-center justify-between gap-2">
                <select
                  value={newChannelCategory}
                  onChange={(e) => setNewChannelCategory(e.target.value as ChatChannel["category"])}
                  className="rounded-md border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-2 py-1 text-[11px] text-[var(--foreground)]"
                >
                  <option value="custom">Custom</option>
                  <option value="general">General</option>
                  <option value="incidents">Incidents</option>
                  <option value="appeals">Appeals</option>
                  <option value="ops">Bot Ops</option>
                </select>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setShowNewChannel(false)}
                    className="rounded-md px-2 py-1 text-[11px] text-[var(--muted)] hover:text-[var(--foreground)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingChannel}
                    className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {creatingChannel ? "..." : "Add"}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
            {channels.map((ch) => {
              const active = ch.id === activeChannelId;
              return (
                <div
                  key={ch.id}
                  className={`group flex items-center justify-between rounded-lg px-2.5 py-2 transition-colors ${
                    active
                      ? "bg-indigo-600/15 text-[var(--foreground)]"
                      : "text-[var(--muted)] hover:bg-[var(--glass-surface)] hover:text-[var(--foreground)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveChannelId(ch.id);
                      setMobilePane("chat");
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-medium"
                  >
                    <ChannelIcon category={ch.category} />
                    <span className="truncate">{ch.name}</span>
                  </button>
                  <div className="flex items-center gap-1">
                    {ch.unread_count > 0 && (
                      <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                        {ch.unread_count > 99 ? "99+" : ch.unread_count}
                      </span>
                    )}
                    {!ch.is_default && me?.canManageChannels && (
                      <button
                        type="button"
                        onClick={() => void handleArchiveChannel(ch)}
                        title={`Archive #${ch.name}`}
                        aria-label={`Archive #${ch.name}`}
                        className="hidden rounded p-0.5 text-[var(--muted)] hover:text-rose-500 group-hover:block"
                      >
                        <Archive size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Current user badge showing role directly beside name */}
          {me && (
            <div className="border-t border-[var(--border)] bg-[var(--glass-surface)] px-3 py-2.5">
              <div className="flex items-center gap-2.5">
                <AvatarCircle userId={me.id} name={me.name} avatar={me.avatar} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                      {me.name}
                    </span>
                    <RoleBadge label={me.roleLabel} tier={me.roleTier} />
                  </div>
                  <div className="text-[10px] text-[var(--muted)]">
                    {databaseMode === "postgres" ? "Synced via PostgreSQL" : "Database not connected"}
                  </div>
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* CENTER: Message Stream & Composer */}
        <section
          className={`${
            mobilePane === "chat" ? "flex" : "hidden lg:flex"
          } min-w-0 flex-1 flex-col`}
        >
          {/* Channel Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                {activeChannel && <ChannelIcon category={activeChannel.category} size={17} />}
                <h3 className="m-0 truncate text-sm font-bold text-[var(--foreground)]">
                  {activeChannel ? activeChannel.name : "staff-chat"}
                </h3>
                {settings.slow_mode_seconds > 0 && (
                  <span className="rounded border border-[var(--border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--muted)]">
                    {settings.slow_mode_seconds}s slowmode
                  </span>
                )}
                {settings.relay_enabled && (
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                      botApiConfigured
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    {botApiConfigured ? "Discord relay on" : "Relay queued"}
                  </span>
                )}
              </div>
              {activeChannel?.topic && (
                <p className="m-0 mt-0.5 truncate text-[11px] text-[var(--muted)]">
                  {activeChannel.topic}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <label className="relative flex items-center">
                <Search size={13} className="pointer-events-none absolute left-2 text-[var(--muted)]" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search chat..."
                  aria-label="Search Staff Chat"
                  className="w-32 rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] py-1 pl-7 pr-2 text-[11px] text-[var(--foreground)] focus:w-44 focus:outline-none sm:w-36"
                />
              </label>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as "" | Priority)}
                aria-label="Filter by priority"
                className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-2 py-1 text-[11px] text-[var(--foreground)]"
              >
                <option value="">All tags</option>
                <option value="urgent">Urgent</option>
                <option value="important">Important</option>
                <option value="resolved">Resolved</option>
              </select>

              <button
                type="button"
                onClick={() => setPinnedOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium ${
                  pinnedOnly
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "border-[var(--border)] bg-[var(--glass-subtle-bg)] text-[var(--muted)] hover:text-[var(--foreground)]"
                }`}
                title="Show pinned messages"
              >
                <Pin size={12} />
                <span className="font-mono tabular-nums">{pinnedCount}</span>
              </button>

              <button
                type="button"
                onClick={() => activeChannelId && void loadMessages(activeChannelId, { silent: true })}
                title="Refresh messages"
                aria-label="Refresh messages"
                className="rounded-lg border border-[var(--border)] bg-[var(--glass-subtle-bg)] p-1.5 text-[var(--muted)] hover:text-[var(--foreground)]"
              >
                <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
              </button>

              <button
                type="button"
                onClick={() => setShowRoster((v) => !v)}
                title="Toggle staff roster"
                aria-label="Toggle staff roster"
                className={`hidden rounded-lg border p-1.5 lg:inline-flex ${
                  showRoster
                    ? "border-indigo-500/40 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                    : "border-[var(--border)] bg-[var(--glass-subtle-bg)] text-[var(--muted)] hover:text-[var(--foreground)]"
                }`}
              >
                <Users size={13} />
              </button>
            </div>
          </div>

          {/* Inline Admin Settings Drawer */}
          {showSettings && me?.canManageChannels && (
            <form
              onSubmit={handleSaveSettings}
              className="grid gap-3 border-b border-[var(--border)] bg-[var(--glass-surface)] px-4 py-3 text-xs sm:grid-cols-2"
            >
              <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-3 py-2">
                <span>Forward to Discord via bot API</span>
                <input
                  type="checkbox"
                  checked={settingsDraft.relay_enabled}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({ ...s, relay_enabled: e.target.checked }))
                  }
                  className="accent-indigo-600"
                />
              </label>
              <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-3 py-2">
                <span>Relay Urgent / Important only</span>
                <input
                  type="checkbox"
                  checked={settingsDraft.relay_urgent_only}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({ ...s, relay_urgent_only: e.target.checked }))
                  }
                  className="accent-indigo-600"
                />
              </label>
              <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-3 py-2">
                <span>Allow staff to pin messages</span>
                <input
                  type="checkbox"
                  checked={settingsDraft.allow_staff_pin}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({ ...s, allow_staff_pin: e.target.checked }))
                  }
                  className="accent-indigo-600"
                />
              </label>
              <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-3 py-2">
                <span>Slow mode (seconds)</span>
                <input
                  type="number"
                  min={0}
                  max={300}
                  value={settingsDraft.slow_mode_seconds}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({
                      ...s,
                      slow_mode_seconds: Math.max(0, Math.min(300, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-16 rounded border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-2 py-0.5 text-right font-mono"
                />
              </label>
              <div className="flex items-center justify-between gap-2 sm:col-span-2">
                <input
                  value={settingsDraft.relay_channel_id ?? ""}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({ ...s, relay_channel_id: e.target.value || null }))
                  }
                  placeholder="Optional Discord staff channel ID for bot relay (17–20 digits)"
                  className="flex-1 rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-2.5 py-1.5 font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-[11px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {savingSettings ? "Saving..." : "Save"}
                </button>
              </div>
            </form>
          )}

          {/* Messages List */}
          <div className="flex-1 overflow-y-auto px-4 py-4">
            {databaseMode !== "postgres" ? (
              <div className="mx-auto my-10 max-w-md rounded-2xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] p-6 text-center">
                <Shield size={28} className="mx-auto text-indigo-500" />
                <h4 className="mt-3 text-sm font-bold text-[var(--foreground)]">
                  Database not connected in this deployment
                </h4>
                <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
                  {databaseReason ||
                    "Check that DATABASE_URL is added in your Cloudflare Worker Variables & Secrets (and CHRYNA_MOCK_MODE is not true), then redeploy."}
                </p>
                <p className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--glass-surface)] px-3 py-2 text-[11px] text-[var(--muted)]">
                  If you already ran the SQL files in Neon, verify your Cloudflare{" "}
                  <code className="font-mono text-[var(--foreground)]">DATABASE_URL</code> secret
                  points to that same Neon branch and redeploy.
                </p>
              </div>
            ) : loadingMessages ? (
              <div className="py-12 text-center text-xs text-[var(--muted)]">
                Loading messages...
              </div>
            ) : messages.length === 0 ? (
              <div className="mx-auto my-12 max-w-sm text-center">
                <MessageSquareText size={26} className="mx-auto text-[var(--muted)] opacity-60" />
                <p className="mt-3 text-sm font-semibold text-[var(--foreground)]">
                  {pinnedOnly
                    ? "No pinned messages in this channel yet."
                    : searchQuery || priorityFilter
                      ? "No messages match your current filter."
                      : `Welcome to #${activeChannel?.name ?? "staff"}`}
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {pinnedOnly
                    ? "Pin important decisions or escalation notes so staff can find them quickly."
                    : "Start a staff thread below. Your verified server role badge appears right beside your name."}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {messages.map((msg, idx) => {
                  const prev = messages[idx - 1];
                  const showDay =
                    !prev || formatDay(prev.created_at) !== formatDay(msg.created_at);
                  const isOwn = me?.id === msg.author_id;
                  const canDelete = isOwn || Boolean(me?.canModerateChat);
                  const canPin = Boolean(me?.canModerateChat) || (settings.allow_staff_pin && Boolean(me?.canPinMessages));
                  const priorityMeta = PRIORITY_STYLES[msg.priority] ?? PRIORITY_STYLES.normal;

                  return (
                    <div key={msg.id}>
                      {showDay && (
                        <div className="my-4 flex items-center gap-3">
                          <div className="h-px flex-1 bg-[var(--border)]" />
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                            {formatDay(msg.created_at)}
                          </span>
                          <div className="h-px flex-1 bg-[var(--border)]" />
                        </div>
                      )}

                      <article
                        className={`group relative rounded-xl px-2 py-2 transition-colors hover:bg-[var(--glass-subtle-bg)] ${priorityMeta.border}`}
                      >
                        {/* Quote Reply Context */}
                        {msg.reply_to && (
                          <div className="mb-1.5 ml-11 flex items-center gap-1.5 text-[11px] text-[var(--muted)]">
                            <Reply size={11} className="shrink-0 rotate-180" />
                            <span className="font-semibold text-[var(--foreground)]">
                              {msg.reply_to.author_name}
                            </span>
                            <RoleBadge
                              label={msg.reply_to.author_role}
                              tier={msg.reply_to.author_role_tier}
                            />
                            <span className="truncate opacity-80">{msg.reply_to.content}</span>
                          </div>
                        )}

                        <div className="flex items-start gap-3">
                          <AvatarCircle
                            userId={msg.author_id}
                            name={msg.author_name}
                            avatar={msg.author_avatar}
                            size={34}
                          />

                          <div className="min-w-0 flex-1">
                            {/* AUTHOR NAME + ROLE BADGE SIDE-BY-SIDE */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-[var(--foreground)]">
                                {msg.author_name}
                              </span>
                              <RoleBadge
                                label={msg.author_role}
                                tier={msg.author_role_tier}
                              />
                              {msg.priority !== "normal" && (
                                <span
                                  className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${priorityMeta.badge}`}
                                >
                                  {priorityMeta.label}
                                </span>
                              )}
                              {msg.is_pinned && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                                  <Pin size={10} /> Pinned
                                </span>
                              )}
                              <span className="font-mono text-[10px] text-[var(--muted)] tabular-nums">
                                {formatTime(msg.created_at)}
                              </span>
                              {msg.edited_at && (
                                <span className="text-[10px] text-[var(--muted)]">(edited)</span>
                              )}
                              {msg.discord_relay_status === "sent" && (
                                <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                                  · relayed
                                </span>
                              )}
                              {msg.discord_relay_status === "pending_sync" && (
                                <span className="text-[10px] text-amber-600 dark:text-amber-400">
                                  · relay queued
                                </span>
                              )}
                            </div>

                            {/* Body or Inline Edit */}
                            {editingId === msg.id ? (
                              <div className="mt-1.5 space-y-2">
                                <textarea
                                  value={editingText}
                                  onChange={(e) => setEditingText(e.target.value)}
                                  maxLength={2000}
                                  rows={2}
                                  className="w-full rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-xs text-[var(--foreground)]"
                                />
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveEdit(msg.id)}
                                    className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingId(null);
                                      setEditingText("");
                                    }}
                                    className="rounded-md border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--muted)]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <p className="m-0 mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[var(--foreground)]">
                                {renderMessageText(msg.content)}
                              </p>
                            )}

                            {/* Reactions Row */}
                            {msg.reactions.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {msg.reactions.map((r) => (
                                  <button
                                    key={r.emoji}
                                    type="button"
                                    onClick={() => void handleToggleReaction(msg.id, r.emoji)}
                                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] transition-colors ${
                                      r.reacted
                                        ? "border-indigo-500/45 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                                        : "border-[var(--border)] bg-[var(--glass-surface)] text-[var(--muted)] hover:text-[var(--foreground)]"
                                    }`}
                                  >
                                    <span>{r.emoji}</span>
                                    <span className="font-mono text-[10px] tabular-nums">{r.count}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Hover Actions Toolbar */}
                        <div className="absolute -top-2.5 right-2 hidden items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--glass-surface-strong)] p-0.5 shadow-md group-hover:flex">
                          <button
                            type="button"
                            onClick={() =>
                              setPickerMessageId((prev) => (prev === msg.id ? null : msg.id))
                            }
                            title="Add reaction"
                            aria-label="Add reaction"
                            className="rounded p-1 text-[var(--muted)] hover:bg-[var(--glass-subtle-bg)] hover:text-[var(--foreground)]"
                          >
                            <SmilePlus size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReplyTo(msg);
                              textareaRef.current?.focus();
                            }}
                            title="Reply"
                            aria-label="Reply"
                            className="rounded p-1 text-[var(--muted)] hover:bg-[var(--glass-subtle-bg)] hover:text-[var(--foreground)]"
                          >
                            <Reply size={13} />
                          </button>
                          {canPin && (
                            <button
                              type="button"
                              onClick={() => void handleTogglePin(msg)}
                              title={msg.is_pinned ? "Unpin" : "Pin"}
                              aria-label={msg.is_pinned ? "Unpin message" : "Pin message"}
                              className="rounded p-1 text-[var(--muted)] hover:bg-[var(--glass-subtle-bg)] hover:text-amber-500"
                            >
                              {msg.is_pinned ? <PinOff size={13} /> : <Pin size={13} />}
                            </button>
                          )}
                          {(isOwn || me?.canModerateChat) && msg.priority !== "resolved" && (
                            <button
                              type="button"
                              onClick={() => void handleSetPriority(msg, "resolved")}
                              title="Mark resolved"
                              aria-label="Mark resolved"
                              className="rounded p-1 text-[var(--muted)] hover:bg-[var(--glass-subtle-bg)] hover:text-emerald-500"
                            >
                              <CheckCircle2 size={13} />
                            </button>
                          )}
                          {isOwn && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(msg.id);
                                setEditingText(msg.content);
                              }}
                              title="Edit message"
                              aria-label="Edit message"
                              className="rounded p-1 text-[var(--muted)] hover:bg-[var(--glass-subtle-bg)] hover:text-[var(--foreground)]"
                            >
                              <Edit3 size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void copyMessage(msg.content)}
                            title="Copy text"
                            aria-label="Copy text"
                            className="rounded p-1 text-[var(--muted)] hover:bg-[var(--glass-subtle-bg)] hover:text-[var(--foreground)]"
                          >
                            <Copy size={13} />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(msg)}
                              title="Delete message"
                              aria-label="Delete message"
                              className="rounded p-1 text-[var(--muted)] hover:bg-[var(--glass-subtle-bg)] hover:text-rose-500"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>

                        {pickerMessageId === msg.id && (
                          <div className="absolute right-2 top-6 z-20 flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--glass-surface-strong)] p-1 shadow-lg">
                            {QUICK_REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => void handleToggleReaction(msg.id, emoji)}
                                className="rounded px-1.5 py-1 text-sm hover:bg-[var(--glass-subtle-bg)]"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}
                      </article>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>
            )}
          </div>

          {/* Composer */}
          <div className="relative border-t border-[var(--border)] bg-[var(--glass-subtle-bg)] px-4 py-3">
            {replyTo && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--glass-surface)] px-3 py-1.5 text-[11px]">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Reply size={12} className="shrink-0 text-indigo-500" />
                  <span className="text-[var(--muted)]">Replying to</span>
                  <span className="font-semibold text-[var(--foreground)]">{replyTo.author_name}</span>
                  <RoleBadge label={replyTo.author_role} tier={replyTo.author_role_tier} />
                  <span className="truncate text-[var(--muted)]">{replyTo.content}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  aria-label="Cancel reply"
                  className="rounded p-0.5 text-[var(--muted)] hover:text-[var(--foreground)]"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            {showMentions && roster.length > 0 && (
              <div className="absolute bottom-24 left-4 z-20 max-h-48 w-64 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--glass-surface-strong)] p-1.5 shadow-xl">
                {roster.map((member) => (
                  <button
                    key={member.user_id}
                    type="button"
                    onClick={() => insertMention(member.display_name)}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-[var(--glass-subtle-bg)]"
                  >
                    <AvatarCircle
                      userId={member.user_id}
                      name={member.display_name}
                      avatar={member.avatar}
                      size={22}
                    />
                    <span className="truncate font-medium text-[var(--foreground)]">
                      {member.display_name}
                    </span>
                    <RoleBadge label={member.role_label} tier={member.role_tier} />
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleSend} className="space-y-2">
              <div className="flex items-end gap-2 rounded-xl border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2">
                <button
                  type="button"
                  onClick={() => setShowMentions((v) => !v)}
                  title="Mention staff member"
                  aria-label="Mention staff member"
                  className="mb-0.5 rounded p-1 text-[var(--muted)] hover:bg-[var(--glass-subtle-bg)] hover:text-[var(--foreground)]"
                >
                  <AtSign size={15} />
                </button>
                <textarea
                  ref={textareaRef}
                  value={composer}
                  onChange={(e) => setComposer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  disabled={me?.roleTier === "viewer"}
                  maxLength={2000}
                  rows={1}
                  placeholder={
                    me?.roleTier === "viewer"
                      ? "Read-only viewer access"
                      : databaseMode === "postgres"
                        ? `Message #${activeChannel?.name ?? "staff"}...`
                        : "Connect DATABASE_URL to start posting in Staff Chat..."
                  }
                  className="max-h-28 flex-1 resize-none bg-transparent text-xs leading-relaxed text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={sending || !composer.trim() || me?.roleTier === "viewer"}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-40"
                >
                  <Send size={13} />
                  <span className="hidden sm:inline">{sending ? "Sending" : "Send"}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--muted)]">
                <div className="flex items-center gap-1">
                  <span>Tag:</span>
                  {(["normal", "important", "urgent", "resolved"] as Priority[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setComposerPriority(p)}
                      className={`rounded border px-1.5 py-0.5 font-medium capitalize transition-colors ${
                        composerPriority === p
                          ? p === "urgent"
                            ? "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            : p === "important"
                              ? "border-indigo-500/40 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                              : p === "resolved"
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "border-[var(--border)] bg-[var(--glass-surface)] text-[var(--foreground)]"
                          : "border-transparent text-[var(--muted)] hover:border-[var(--border)]"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <span>Enter to send · Shift+Enter newline</span>
                  <span className="font-mono tabular-nums">{composer.length}/2000</span>
                </div>
              </div>
            </form>
          </div>
        </section>

        {/* RIGHT SIDEBAR: Active Staff Roster with Role Badges beside names */}
        <aside
          className={`${
            mobilePane === "roster"
              ? "flex w-full"
              : showRoster
                ? "hidden lg:flex lg:w-[238px]"
                : "hidden"
          } shrink-0 flex-col border-l border-[var(--border)] bg-[var(--glass-subtle-bg)]`}
        >
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--foreground)]">
              Staff Roster · {roster.length}
            </span>
            <Check size={13} className="text-emerald-500" />
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
            {roster.map((member) => (
              <button
                key={member.user_id}
                type="button"
                onClick={() => insertMention(member.display_name)}
                title={`Click to @mention ${member.display_name}`}
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-[var(--glass-surface)]"
              >
                <AvatarCircle
                  userId={member.user_id}
                  name={member.display_name}
                  avatar={member.avatar}
                  size={30}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                      {member.display_name}
                    </span>
                    <RoleBadge label={member.role_label} tier={member.role_tier} />
                  </div>
                  <div className="text-[10px] text-[var(--muted)]">
                    {member.is_self
                      ? "You"
                      : member.last_seen_at
                        ? `Active ${formatDay(member.last_seen_at)}`
                        : "Assigned staff"}
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div className="border-t border-[var(--border)] px-3 py-2.5 text-[10px] leading-relaxed text-[var(--muted)]">
            Role badges are assigned by the server from owner status, Discord permissions, and
            Staff Management.
          </div>
        </aside>
      </div>
    </div>
  );
}
