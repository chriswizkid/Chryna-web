"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Clock3, RefreshCw, Ticket } from "lucide-react";

type TicketPanel = {
  panel_id: string;
  name: string;
  mode: "single" | "multiple" | "selective";
  title: string;
  enabled: boolean;
  transcript_enabled: boolean;
  transcript_channel_mode: "existing" | "create" | "none";
  last_synced_at: string | null;
  sync_error: string | null;
};

type TicketType = {
  ticket_type_id: string;
  panel_id: string;
  label: string;
  enabled: boolean;
  questions: unknown[];
};

type TicketRecord = {
  id: string;
  ticket_number: number;
  channel_id: string | null;
  creator_id: string;
  status: string;
  assigned_staff_id: string | null;
  created_at: string;
  closed_at: string | null;
  close_reason: string | null;
};

type TicketResponse = {
  panels: TicketPanel[];
  types: TicketType[];
  tickets: TicketRecord[];
};

function dateLabel(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

export default function TicketsPage({ guildId }: { guildId: string }) {
  const router = useRouter();
  const [data, setData] = useState<TicketResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/dashboard/${guildId}/tickets`, {
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.code === "SESSION_REFRESH_REQUIRED") {
          router.push(`/api/auth/refresh?returnTo=${encodeURIComponent(`/dashboard?server=${guildId}`)}`);
          return;
        }
        throw new Error(result.error || "Could not load ticket settings.");
      }
      setData(result as TicketResponse);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load ticket settings.");
    } finally {
      setLoading(false);
    }
  }, [guildId, router]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const typesByPanel = useMemo(() => {
    const grouped = new Map<string, TicketType[]>();
    for (const type of data?.types ?? []) {
      const current = grouped.get(type.panel_id) ?? [];
      current.push(type);
      grouped.set(type.panel_id, current);
    }
    return grouped;
  }, [data]);

  if (loading) {
    return (
      <section className="panel placeholder-panel">
        <RefreshCw className="servers-spinner" size={22} />
        <h3>Loading ticket data</h3>
        <p>Reading the selected server&apos;s ticket panels and recent requests.</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="panel placeholder-panel">
        <AlertCircle size={24} />
        <h3>Ticket data unavailable</h3>
        <p>{error}</p>
        <button className="subtle-button" onClick={() => { setLoading(true); void load(); }}>
          <RefreshCw size={15} /> Retry
        </button>
      </section>
    );
  }

  return (
    <div className="ticket-dashboard-content">
      <div className="section-heading">
        <div>
          <h3>Ticket panels</h3>
          <p>Configuration stored in the shared Chryna database.</p>
        </div>
        <button className="subtle-button" onClick={() => { setLoading(true); void load(); }}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {!data?.panels.length ? (
        <section className="panel empty-state">
          <div className="empty-icon"><Ticket size={23} /></div>
          <strong>No ticket panels configured</strong>
          <span>Create the first panel to start accepting support requests.</span>
        </section>
      ) : (
        <div className="ticket-panels-grid">
          {data.panels.map((panel) => {
            const panelTypes = typesByPanel.get(panel.panel_id) ?? [];
            return (
              <article className="panel ticket-panel-card" key={panel.panel_id}>
                <div className="panel-heading">
                  <div>
                    <h3>{panel.name}</h3>
                    <p>{panel.title}</p>
                  </div>
                  <span className={`ticket-panel-status ${panel.enabled ? "enabled" : "disabled"}`}>
                    {panel.enabled ? "Enabled" : "Disabled"}
                  </span>
                </div>
                <div className="ticket-panel-meta">
                  <span>Mode: {panel.mode}</span>
                  <span>{panelTypes.length} ticket types</span>
                  <span>Transcripts: {panel.transcript_enabled ? `On (${panel.transcript_channel_mode})` : "Off"}</span>
                </div>
                {panel.sync_error ? (
                  <p className="ticket-panel-error"><AlertCircle size={14} /> {panel.sync_error}</p>
                ) : (
                  <p className="ticket-panel-sync"><CheckCircle2 size={14} /> Last synced: {dateLabel(panel.last_synced_at)}</p>
                )}
                <div className="ticket-type-list">
                  {panelTypes.map((type) => (
                    <div className="ticket-type-row" key={type.ticket_type_id}>
                      <span>{type.label}</span>
                      <small>{type.enabled ? "Enabled" : "Disabled"} · {(type.questions ?? []).length} questions</small>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="section-heading ticket-history-heading">
        <div>
          <h3>Recent tickets</h3>
          <p>Latest 50 requests for this server.</p>
        </div>
        <span className="ticket-history-count"><Clock3 size={14} /> {data?.tickets.length ?? 0} records</span>
      </div>

      <section className="panel ticket-history-panel">
        {!data?.tickets.length ? (
          <div className="empty-state">
            <div className="empty-icon"><Ticket size={23} /></div>
            <strong>No tickets yet</strong>
            <span>New support requests will appear here.</span>
          </div>
        ) : (
          <div className="ticket-table-wrap">
            <table className="ticket-table">
              <thead>
                <tr><th>Ticket</th><th>Member</th><th>Status</th><th>Opened</th><th>Assigned staff</th></tr>
              </thead>
              <tbody>
                {data.tickets.map((ticket) => (
                  <tr key={ticket.id}>
                    <td>#{ticket.ticket_number}</td>
                    <td>{ticket.creator_id}</td>
                    <td><span className={`ticket-record-status ${ticket.status === "open" ? "open" : "closed"}`}>{ticket.status}</span></td>
                    <td>{dateLabel(ticket.created_at)}</td>
                    <td>{ticket.assigned_staff_id ?? "Unclaimed"}</td>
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
