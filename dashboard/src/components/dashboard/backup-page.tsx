"use client";

import { useState } from "react";
import { AlertCircle, Archive, Download, ShieldCheck } from "lucide-react";

export default function BackupPage({ guildId }: { guildId: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function exportBackup() {
    setLoading(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/dashboard/${guildId}/backup`, { cache: "no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Could not create a configuration backup.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `chryna-backup-${guildId}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setNotice("Your server configuration backup has been generated.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create a configuration backup.");
    } finally { setLoading(false); }
  }

  return (
    <div className="backup-dashboard-content">
      <div className="section-heading"><div><h3>Configuration backups</h3><p>Keep a portable copy of your Chryna server setup.</p></div></div>
      {error && <p className="ticket-panel-error"><AlertCircle size={14} /> {error}</p>}
      {notice && <p className="ticket-panel-sync"><ShieldCheck size={14} /> {notice}</p>}
      <section className="panel backup-card">
        <div className="backup-icon"><Archive size={23} /></div>
        <h3>Export server configuration</h3>
        <p>Download a JSON backup containing your prefix, feature settings, welcome and goodbye messages, invite tracking, audit log settings, AutoMod rules, ticket panels and ticket types.</p>
        <div className="backup-includes">
          <span><ShieldCheck size={14} /> Server settings</span>
          <span><ShieldCheck size={14} /> AutoMod rules and exemptions</span>
          <span><ShieldCheck size={14} /> Ticket panel and type definitions</span>
          <span><ShieldCheck size={14} /> Welcome, goodbye and audit settings</span>
        </div>
        <div className="backup-warning">For safety, active tickets, transcript contents, bot credentials and Discord message IDs are not included. Keep the downloaded file somewhere private because it contains server configuration and role/channel IDs.</div>
        <button className="primary-button" disabled={loading} onClick={() => void exportBackup()}><Download size={16} /> {loading ? "Preparing backup…" : "Download configuration backup"}</button>
      </section>
    </div>
  );
}
