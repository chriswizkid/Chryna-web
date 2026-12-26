"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Server, Hash, Shield } from "lucide-react";
import HealthPage from "@/components/dashboard/health-page";
import InviteTrackingPage from "@/components/dashboard/invite-tracking-page";
import AuditLogsPage from "@/components/dashboard/audit-logs-page";

type ResourceItem = {
  id: string;
  name: string;
  type?: number;
};

export default function ServerManagementPage({
  guildId,
  serverName,
}: {
  guildId: string;
  serverName: string;
}) {
  const [tab, setTab] = useState<"resources" | "health" | "audit" | "invites">("resources");
  const [channels, setChannels] = useState<ResourceItem[]>([]);
  const [roles, setRoles] = useState<ResourceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadResources = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/dashboard/${guildId}/ticket-resources`, { cache: "no-store" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Discord bot connection unavailable for channel/role inspection.");
      }
      const data = await res.json();
      setChannels(Array.isArray(data.channels) ? data.channels : []);
      setRoles(Array.isArray(data.roles) ? data.roles : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load Discord resources.");
    } finally {
      setLoading(false);
    }
  }, [guildId]);

  useEffect(() => {
    void Promise.resolve().then(loadResources);
  }, [loadResources]);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-6 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
              <Server size={20} />
            </div>
            <div>
              <h3 className="m-0 text-base font-semibold text-[var(--foreground)]">{serverName}</h3>
              <p className="mt-0.5 font-mono text-xs text-[var(--muted)] tabular-nums">
                Guild ID: {guildId}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => void loadResources()} className="subtle-button">
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh resources
          </button>
        </div>
      </section>

      <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-3">
        {[
          { id: "resources" as const, label: "Channels & Roles" },
          { id: "health" as const, label: "Health & Permissions" },
          { id: "audit" as const, label: "Audit Logs" },
          { id: "invites" as const, label: "Invite Tracking" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === item.id
                ? "bg-indigo-600 text-white"
                : "text-[var(--muted)] hover:bg-[var(--glass-subtle-bg)] hover:text-[var(--foreground)]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "resources" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5">
            <div className="flex items-center justify-between">
              <h4 className="m-0 flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                <Hash size={15} className="text-[var(--muted)]" /> Channels
              </h4>
              <span className="font-mono text-xs text-[var(--muted)] tabular-nums">
                {channels.length}
              </span>
            </div>
            {error ? (
              <p className="mt-4 text-xs text-[var(--muted)]">{error}</p>
            ) : channels.length === 0 ? (
              <p className="mt-4 text-xs text-[var(--muted)]">
                {loading ? "Loading channels..." : "No channels returned."}
              </p>
            ) : (
              <div className="mt-3 max-h-80 divide-y divide-[var(--border)] overflow-y-auto text-xs">
                {channels.map((ch) => (
                  <div key={ch.id} className="flex items-center justify-between py-2">
                    <span className="text-[var(--foreground)]">#{ch.name}</span>
                    <span className="font-mono text-[10px] text-[var(--muted)] tabular-nums">{ch.id}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[var(--border)] bg-[var(--glass-panel-bg)] p-5">
            <div className="flex items-center justify-between">
              <h4 className="m-0 flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                <Shield size={15} className="text-[var(--muted)]" /> Roles
              </h4>
              <span className="font-mono text-xs text-[var(--muted)] tabular-nums">
                {roles.length}
              </span>
            </div>
            {error ? (
              <p className="mt-4 text-xs text-[var(--muted)]">{error}</p>
            ) : roles.length === 0 ? (
              <p className="mt-4 text-xs text-[var(--muted)]">
                {loading ? "Loading roles..." : "No roles returned."}
              </p>
            ) : (
              <div className="mt-3 max-h-80 divide-y divide-[var(--border)] overflow-y-auto text-xs">
                {roles.map((r) => (
                  <div key={r.id} className="flex items-center justify-between py-2">
                    <span className="text-[var(--foreground)]">@{r.name}</span>
                    <span className="font-mono text-[10px] text-[var(--muted)] tabular-nums">{r.id}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "health" && <HealthPage guildId={guildId} />}
      {tab === "audit" && <AuditLogsPage guildId={guildId} />}
      {tab === "invites" && <InviteTrackingPage guildId={guildId} />}
    </div>
  );
}
