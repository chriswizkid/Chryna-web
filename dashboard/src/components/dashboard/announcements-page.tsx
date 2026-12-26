"use client";

import { useCallback, useEffect, useState } from "react";
import { Megaphone, RefreshCw, Trash2 } from "lucide-react";
import { useFeedback } from "@/components/ui/feedback";

type Announcement = {
  id: string;
  title: string;
  content: string;
  channel_id: string | null;
  embed_color: string;
  embed_image_url: string | null;
  status: string;
  scheduled_for: string | null;
  sent_at: string | null;
  last_error: string | null;
  created_at: string;
};

export default function AnnouncementsPage({
  guildId,
  canManageAnnouncements: initialCanManage = false,
  onChanged,
}: {
  guildId: string;
  canManageAnnouncements?: boolean;
  onChanged?: () => void;
}) {
  const { notify, confirmAction } = useFeedback();
  const [items, setItems] = useState<Announcement[]>([]);
  const [canManage, setCanManage] = useState(initialCanManage);
  const [databaseMode, setDatabaseMode] = useState<"mock" | "postgres">("mock");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [channelId, setChannelId] = useState("");
  const [embedColor, setEmbedColor] = useState("#6366f1");
  const [embedImageUrl, setEmbedImageUrl] = useState("");
  const [mode, setMode] = useState<"draft" | "schedule" | "send">("draft");
  const [scheduledFor, setScheduledFor] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/announcements`, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load announcements.");
      const data = await res.json();
      setItems(Array.isArray(data.announcements) ? data.announcements : []);
      setDatabaseMode(data.databaseMode === "postgres" ? "postgres" : "mock");
      if (typeof data.canManageAnnouncements === "boolean") {
        setCanManage(data.canManageAnnouncements);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Load failed.", "error");
    } finally {
      setLoading(false);
    }
  }, [guildId, notify]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/announcements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          content,
          channelId,
          embedColor,
          embedImageUrl,
          mode,
          scheduledFor: mode === "schedule" ? scheduledFor : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save announcement.");
      notify(
        data.syncState === "pending_sync"
          ? "Saved as pending sync until the Bot API responds."
          : `Announcement saved (${data.syncState}).`,
        data.syncState === "pending_sync" ? "info" : "success"
      );
      setTitle("");
      setContent("");
      setEmbedImageUrl("");
      setScheduledFor("");
      await load();
      onChanged?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Save failed.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: Announcement) => {
    const ok = await confirmAction({
      title: `Delete announcement "${item.title}"?`,
      message: "This removes the saved record from the dashboard.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(
        `/api/v1/guild/${guildId}/announcements?id=${encodeURIComponent(item.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Delete failed.");
      notify("Announcement deleted.", "success");
      await load();
      onChanged?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Delete failed.", "error");
    }
  };

  return (
    <div className="space-y-5">
      {databaseMode === "mock" && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-[var(--foreground)]">
          Database mock mode is active. Live Discord delivery requires both PostgreSQL and the Bot Control API; nothing is faked as sent.
        </div>
      )}

      {!canManage && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] px-4 py-3 text-xs leading-relaxed text-[var(--muted)]">
          Read-only view. Only <strong className="text-[var(--foreground)]">owners</strong> or users granted{" "}
          <strong className="text-[var(--foreground)]">Announcements</strong> permission in the Owner Panel can post or delete announcements.
        </div>
      )}

      {canManage && (
      <div className="grid gap-5 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl lg:col-span-7"
        >
          <div className="flex items-start justify-between">
            <div>
              <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Composer</h3>
              <p className="mt-1 text-xs text-[var(--muted)]">Draft, schedule, or send announcements via your bot API.</p>
            </div>
            <Megaphone size={18} className="text-[var(--muted)]" />
          </div>

          <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
            Title
            <input
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Community update"
              className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
            Content
            <textarea
              required
              rows={5}
              maxLength={4000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your announcement message..."
              className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
              Destination channel ID
              <input
                value={channelId}
                onChange={(e) => setChannelId(e.target.value)}
                placeholder="Required for send/schedule"
                className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 font-mono text-sm text-[var(--foreground)]"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
              Embed accent color
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={embedColor}
                  onChange={(e) => setEmbedColor(e.target.value)}
                  className="h-9 w-12 rounded border border-[var(--border)] bg-transparent p-0.5"
                />
                <input
                  value={embedColor}
                  onChange={(e) => setEmbedColor(e.target.value)}
                  className="w-full rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 font-mono text-sm text-[var(--foreground)]"
                />
              </div>
            </label>
          </div>

          <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
            Embed image URL (optional)
            <input
              type="url"
              value={embedImageUrl}
              onChange={(e) => setEmbedImageUrl(e.target.value)}
              placeholder="https://..."
              className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
              Delivery mode
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as "draft" | "schedule" | "send")}
                className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
              >
                <option value="draft">Save draft</option>
                <option value="schedule">Schedule</option>
                <option value="send">Send now (via Bot API)</option>
              </select>
            </label>

            {mode === "schedule" && (
              <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
                Scheduled time
                <input
                  type="datetime-local"
                  required
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
                />
              </label>
            )}
          </div>

          <div className="flex justify-end pt-2">
            <button type="submit" disabled={saving} className="primary-button">
              {saving
                ? "Saving..."
                : mode === "draft"
                  ? "Save draft"
                  : mode === "schedule"
                    ? "Schedule announcement"
                    : "Send announcement"}
            </button>
          </div>
        </form>

        <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl lg:col-span-5">
          <h3 className="m-0 text-sm font-semibold uppercase tracking-wider text-[var(--muted)]">
            Embed preview
          </h3>
          <div className="mt-4 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--glass-subtle-bg)] p-4">
            <div className="flex items-center gap-2">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: embedColor }}
              />
              <span className="text-sm font-semibold text-[var(--foreground)]">
                {title || "Announcement title"}
              </span>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--muted)]">
              {content || "Your announcement body will preview here as you type."}
            </p>
            {embedImageUrl && (
              <img
                src={embedImageUrl}
                alt="Embed preview"
                className="mt-3 max-h-48 w-full rounded-lg object-cover"
                referrerPolicy="no-referrer"
              />
            )}
          </div>
        </section>
      </div>
      )}

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-4">
          <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Saved announcements</h3>
          <button type="button" onClick={() => void load()} className="subtle-button">
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
        {items.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--muted)]">No announcements saved yet.</p>
        ) : (
          <div className="mt-4 divide-y divide-[var(--border)]">
            {items.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 py-3.5">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--foreground)]">
                    {item.title}
                    <span className="ml-2 font-mono text-[11px] font-normal text-[var(--muted)]">
                      {item.status}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-[var(--muted)]">{item.content}</p>
                  {item.last_error && (
                    <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">{item.last_error}</p>
                  )}
                </div>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(item)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
                    aria-label={`Delete ${item.title}`}
                  >
                    <Trash2 size={13} /> Delete
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
