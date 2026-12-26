"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Send, Trash2, Webhook } from "lucide-react";
import { useFeedback } from "@/components/ui/feedback";

type WebhookRecord = {
  id: string;
  name: string;
  channel_id: string | null;
  masked_url: string;
  events: string[];
  enabled: boolean;
  last_status: string | null;
  last_error: string | null;
  created_at: string;
};

type DeliveryRecord = {
  id: string;
  webhook_id: string;
  event_type: string;
  status: string;
  response_code: number | null;
  error_message: string | null;
  created_at: string;
};

const eventOptions = [
  "moderation",
  "tickets",
  "automod",
  "members",
  "announcements",
  "system",
];

export default function WebhooksPage({ guildId }: { guildId: string }) {
  const { notify, confirmAction } = useFeedback();
  const [webhooks, setWebhooks] = useState<WebhookRecord[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [databaseMode, setDatabaseMode] = useState<"mock" | "postgres">("mock");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [channelId, setChannelId] = useState("");
  const [events, setEvents] = useState<string[]>(["moderation"]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/webhooks`, { cache: "no-store" });
      if (!res.ok) throw new Error("Unable to load webhooks.");
      const data = await res.json();
      setWebhooks(Array.isArray(data.webhooks) ? data.webhooks : []);
      setDeliveries(Array.isArray(data.deliveries) ? data.deliveries : []);
      setDatabaseMode(data.databaseMode === "postgres" ? "postgres" : "mock");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to load webhooks.", "error");
    } finally {
      setLoading(false);
    }
  }, [guildId, notify]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const toggleEvent = (evt: string) => {
    setEvents((prev) =>
      prev.includes(evt) ? prev.filter((item) => item !== evt) : [...prev, evt]
    );
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/webhooks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, url, channelId, events, enabled: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not create webhook.");
      notify("Webhook saved with masked URL.", "success");
      setName("");
      setUrl("");
      setChannelId("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not create webhook.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (id: string) => {
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/webhooks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Webhook test unavailable.");
      notify("Webhook test dispatched.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Webhook test unavailable.", "info");
    }
  };

  const handleDelete = async (hook: WebhookRecord) => {
    const confirmed = await confirmAction({
      title: `Delete webhook "${hook.name}"?`,
      message: "This removes the destination from Chryna immediately and stops future deliveries.",
      confirmLabel: "Delete webhook",
      danger: true,
    });
    if (!confirmed) return;
    try {
      const res = await fetch(`/api/v1/guild/${guildId}/webhooks?id=${encodeURIComponent(hook.id)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not delete webhook.");
      notify("Webhook deleted.", "success");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Delete failed.", "error");
    }
  };

  return (
    <div className="space-y-5">
      {databaseMode === "mock" && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-[var(--foreground)]">
          Database mock mode is active. Webhook URLs are validated strictly (HTTPS only, private/loopback addresses blocked),
          and saving requires a connected PostgreSQL database.
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Add webhook</h3>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Destination URLs are masked after save and never returned in full to the browser.
            </p>
          </div>
          <Webhook size={18} className="text-[var(--muted)]" />
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
            Webhook name
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Moderation log bridge"
              className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 text-sm text-[var(--foreground)]"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)]">
            Channel ID (optional)
            <input
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              placeholder="17–20 digit Discord channel ID"
              className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 font-mono text-sm text-[var(--foreground)]"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-[var(--muted)] md:col-span-2">
            HTTPS webhook URL
            <input
              required
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://discord.com/api/webhooks/..."
              className="rounded-lg border border-[var(--glass-input-border)] bg-[var(--glass-input-bg)] px-3 py-2 font-mono text-sm text-[var(--foreground)]"
            />
          </label>
        </div>

        <div className="mt-4">
          <span className="text-xs text-[var(--muted)]">Subscribed events</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {eventOptions.map((evt) => {
              const selected = events.includes(evt);
              return (
                <button
                  key={evt}
                  type="button"
                  onClick={() => toggleEvent(evt)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? "border-indigo-500/50 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                      : "border-[var(--border)] bg-[var(--glass-subtle-bg)] text-[var(--muted)]"
                  }`}
                >
                  {evt}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="primary-button"
          >
            <Plus size={14} />
            {saving ? "Saving..." : "Save webhook"}
          </button>
        </div>
      </form>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Configured webhooks</h3>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {webhooks.length} destination{webhooks.length === 1 ? "" : "s"} registered
            </p>
          </div>
          <button type="button" onClick={() => void load()} className="subtle-button">
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>

        {loading ? (
          <p className="mt-6 text-xs text-[var(--muted)]">Loading webhooks...</p>
        ) : webhooks.length === 0 ? (
          <p className="mt-6 text-sm text-[var(--muted)]">No webhooks configured yet.</p>
        ) : (
          <div className="mt-4 divide-y divide-[var(--border)]">
            {webhooks.map((hook) => (
              <div key={hook.id} className="flex flex-wrap items-center justify-between gap-4 py-3.5">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--foreground)]">
                    {hook.name}
                    <span className="ml-2 text-xs font-normal text-[var(--muted)]">
                      {hook.enabled ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-[var(--muted)]">{hook.masked_url}</div>
                  <div className="mt-1 text-xs text-[var(--muted)]">
                    Events: {Array.isArray(hook.events) ? hook.events.join(" · ") : "—"}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleTest(hook.id)}
                    className="subtle-button"
                  >
                    <Send size={13} /> Test
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(hook)}
                    className="icon-button danger"
                    aria-label={`Delete ${hook.name}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
        <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">Delivery history</h3>
        {deliveries.length === 0 ? (
          <p className="mt-3 text-xs text-[var(--muted)]">No delivery attempts recorded yet.</p>
        ) : (
          <div className="ticket-table-wrap mt-4">
            <table className="ticket-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Status</th>
                  <th>Code</th>
                  <th>Error</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td>{d.event_type}</td>
                    <td>{d.status}</td>
                    <td className="font-mono tabular-nums">{d.response_code ?? "—"}</td>
                    <td>{d.error_message || "—"}</td>
                    <td className="font-mono tabular-nums">{new Date(d.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
