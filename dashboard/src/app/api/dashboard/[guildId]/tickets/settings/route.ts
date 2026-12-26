import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getDiscordBotToken } from "@/lib/integration-config";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ guildId: string }> };
const idPattern = /^\d{17,20}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const modes = new Set(["single", "multiple", "selective"]);
const channelModes = new Set(["existing", "create", "none"]);
const buttonStyles = new Set(["primary", "secondary", "success", "danger"]);

function text(value: unknown, max: number, fallback = "") {
  return typeof value === "string" ? value.trim().slice(0, max) : fallback;
}
function ids(value: unknown) {
  if (!Array.isArray(value) || value.length > 50) return null;
  const result = [...new Set(value.filter((v): v is string => typeof v === "string" && idPattern.test(v)))];
  return result.length === value.length ? result : null;
}
function questions(value: unknown) {
  if (!Array.isArray(value) || value.length > 12) return null;
  const result: Array<{ label: string; style: "short" | "paragraph"; required: boolean; maxLength: number; placeholder?: string }> = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const q = raw as Record<string, unknown>;
    const label = text(q.label ?? q.question, 45);
    const style: "short" | "paragraph" = q.style === "paragraph" ? "paragraph" : "short";
    const maxLength = Math.min(1000, Math.max(1, Number(q.maxLength) || 500));
    if (!label) return null;
    result.push({
      label,
      style,
      required: q.required !== false,
      maxLength,
      ...(text(q.placeholder, 100) ? { placeholder: text(q.placeholder, 100) } : {}),
    });
  }
  return result;
}
function jsonObject(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

async function loadGuildResources(guildId: string) {
  const token = getDiscordBotToken();
  if (!token) throw new Error("Discord bot token is not configured.");
  const headers = { Authorization: `Bot ${token}` };
  const [channelsResponse, rolesResponse] = await Promise.all([
    fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, { headers, cache: "no-store" }),
    fetch(`https://discord.com/api/v10/guilds/${guildId}/roles`, { headers, cache: "no-store" }),
  ]);
  if (!channelsResponse.ok || !rolesResponse.ok) throw new Error("Could not verify the selected server channels and roles.");
  const channels = await channelsResponse.json() as Array<{ id: string; type: number }>;
  const roles = await rolesResponse.json() as Array<{ id: string; managed: boolean; name: string }>;
  return {
    channels: new Map(channels.map((channel) => [channel.id, channel.type])),
    roles: new Set(roles.filter((role) => !role.managed && role.name !== "@everyone").map((role) => role.id)),
  };
}

export async function POST(request: Request, { params }: Context) {
  const { guildId } = await params;
  const authorization = await requireGuildAccess(guildId);
  if ("response" in authorization) return authorization.response;
  if (!authorization.access.canManageGuild && !authorization.access.canManageBot) return fail("You do not have permission to change ticket settings.", 403);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid request body.");
  }
  const action = body.action;
  const db = getDb();

  try {
    if (action === "panel.create") {
      const name = text(body.name, 80);
      const mode = text(body.mode, 20);
      const channelId = text(body.panel_channel_id, 20);
      const transcriptMode = text(body.transcript_channel_mode, 20, "none");
      const transcriptChannelId = body.transcript_channel_id === null || body.transcript_channel_id === "" ? null : text(body.transcript_channel_id, 20);
      const logChannelId = body.log_channel_id === null || body.log_channel_id === "" ? null : text(body.log_channel_id, 20);
      const color = Number(body.color ?? 8488178);
      if (!name) return fail("Enter a name for this panel.");
      if (!modes.has(mode)) return fail("Choose Single, Multiple or Selective mode.");
      if (!idPattern.test(channelId)) return fail("Choose a valid panel text channel.");
      if (!channelModes.has(transcriptMode)) return fail("Choose a valid transcript destination.");
      if (transcriptMode === "existing" && (!transcriptChannelId || !idPattern.test(transcriptChannelId))) return fail("Choose a transcript destination channel.");
      if (transcriptMode !== "existing" && transcriptChannelId) return fail("Only an existing transcript destination can have a channel ID.");
      if (logChannelId && !idPattern.test(logChannelId)) return fail("Choose a valid log channel.");
      if (!Number.isInteger(color) || color < 0 || color > 16777215) return fail("Choose a valid panel colour.");
      let resources: Awaited<ReturnType<typeof loadGuildResources>>;
      try { resources = await loadGuildResources(guildId); }
      catch { return fail("Could not verify this server's channels and roles. Check the bot's access.", 502); }
      if (resources.channels.get(channelId) !== 0) return fail("The panel destination must be a text channel.");
      if (logChannelId && resources.channels.get(logChannelId) !== 0) return fail("The log destination must be a text channel in this server.");
      if (transcriptMode === "existing" && transcriptChannelId && resources.channels.get(transcriptChannelId) !== 0) return fail("The transcript destination must be a text channel in this server.");
      const client = await db.connect();
      let panelId: string;
      try {
        await client.query("BEGIN");
        const created = await client.query(
          `INSERT INTO ticket_panels (guild_id,name,mode,panel_channel_id,title,description,color,enabled,log_channel_id,settings,transcript_enabled,transcript_channel_mode,transcript_channel_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13) RETURNING panel_id`,
          [guildId, name, mode, channelId, text(body.title, 256, "Contact Support") || "Contact Support",
            text(body.description, 4000, "Choose a ticket type below.") || "Choose a ticket type below.",
            color, body.enabled !== false, logChannelId, JSON.stringify(jsonObject(body.settings)),
            body.transcript_enabled === true, transcriptMode, transcriptChannelId],
        );
        panelId = String(created.rows[0]?.panel_id ?? "");
        if (!uuidPattern.test(panelId)) throw new Error("Ticket panel creation returned an invalid identifier.");
        if (body.createStarterType !== false) {
          await client.query(
            `INSERT INTO ticket_types (guild_id,panel_id,type_key,label,description,sort_order)
             VALUES ($1,$2,'general-support','General Support','Ask a question or get help from the team.',0)`,
            [guildId, panelId],
          );
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
      return NextResponse.json({ ok: true, panelId }, { status: 201 });
    }

    if (action === "panel.update") {
      const panelId = text(body.panel_id, 36);
      if (!uuidPattern.test(panelId)) return fail("Invalid panel.");
      const name = text(body.name, 80);
      const mode = text(body.mode, 20);
      const title = text(body.title, 256);
      const description = text(body.description, 4000);
      const panelChannelId = text(body.panel_channel_id, 20);
      const logChannelId = body.log_channel_id === null || body.log_channel_id === "" ? null : text(body.log_channel_id, 20);
      const transcriptEnabled = body.transcript_enabled === true;
      const transcriptMode = text(body.transcript_channel_mode, 20, "none");
      const transcriptChannelId = body.transcript_channel_id === null || body.transcript_channel_id === "" ? null : text(body.transcript_channel_id, 20);
      const color = Number(body.color);
      if (!name || !modes.has(mode) || !title || !description || !idPattern.test(panelChannelId)) return fail("Complete the required panel fields.");
      if (logChannelId && !idPattern.test(logChannelId)) return fail("Choose a valid log channel.");
      if (!channelModes.has(transcriptMode)) return fail("Choose a valid transcript destination.");
      if (transcriptMode === "existing" && (!transcriptChannelId || !idPattern.test(transcriptChannelId))) return fail("Choose a transcript destination channel.");
      if (transcriptMode !== "existing" && transcriptChannelId) return fail("Only an existing transcript destination can have a channel ID.");
      if (!Number.isInteger(color) || color < 0 || color > 16777215) return fail("Choose a valid panel colour.");
      let resources: Awaited<ReturnType<typeof loadGuildResources>>;
      try { resources = await loadGuildResources(guildId); }
      catch { return fail("Could not verify this server's channels and roles. Check the bot's access.", 502); }
      if (resources.channels.get(panelChannelId) !== 0) return fail("The panel destination must be a text channel.");
      if (logChannelId && resources.channels.get(logChannelId) !== 0) return fail("The log destination must be a text channel in this server.");
      if (transcriptMode === "existing" && transcriptChannelId && resources.channels.get(transcriptChannelId) !== 0) return fail("The transcript destination must be a text channel in this server.");
      const result = await db.query(
        `UPDATE ticket_panels SET name=$3,mode=$4,panel_channel_id=$5,title=$6,description=$7,
          color=$8,enabled=$9,log_channel_id=$10,settings=$11::jsonb,
          transcript_enabled=$12,transcript_channel_mode=$13,transcript_channel_id=$14,
          updated_at=NOW()
         WHERE panel_id=$1 AND guild_id=$2 RETURNING panel_id`,
        [panelId, guildId, name, mode, panelChannelId, title, description, color,
          body.enabled !== false, logChannelId, JSON.stringify(jsonObject(body.settings)),
          transcriptEnabled, transcriptMode, transcriptChannelId],
      );
      if (!result.rowCount) return fail("Panel not found.", 404);
      return NextResponse.json({ ok: true });
    }

    if (action === "panel.delete") {
      const panelId = text(body.panel_id, 36);
      if (!uuidPattern.test(panelId)) return fail("Invalid panel.");
      const active = await db.query(
        "SELECT 1 FROM tickets WHERE guild_id=$1 AND panel_id=$2 AND status='open' LIMIT 1",
        [guildId, panelId],
      );
      if (active.rowCount) return fail("Close or finish the panel's open tickets before deleting it.", 409);
      const removed = await db.query("DELETE FROM ticket_panels WHERE guild_id=$1 AND panel_id=$2 RETURNING panel_id", [guildId, panelId]);
      if (!removed.rowCount) return fail("Panel not found.", 404);
      return NextResponse.json({ ok: true });
    }

    if (action === "type.create" || action === "type.update") {
      const panelId = text(body.panel_id, 36);
      const typeId = text(body.ticket_type_id, 36);
      const label = text(body.label, 80);
      const description = text(body.description, 1000);
      const key = text(body.type_key, 35).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
      const categoryId = body.category_id === null || body.category_id === "" ? null : text(body.category_id, 20);
      const accessRoles = ids(body.access_role_ids);
      const mentionRoles = ids(body.mention_role_ids);
      const permissionMode = text(body.permission_mode, 20, "access");
      const qs = questions(body.questions);
      const requirements = jsonObject(body.requirements);
      const style = text(body.button_style, 20, "primary");
      const sortOrder = Math.max(0, Math.min(10000, Number(body.sort_order) || 0));
      if (!uuidPattern.test(panelId) || !label || !key || !/^[a-z0-9-]{1,35}$/.test(key)) return fail("Enter a valid ticket type name and key.");
      if (!accessRoles || !mentionRoles || !qs || !buttonStyles.has(style)) return fail("Check the roles, button style and questions. A maximum of 12 questions is allowed.");
      if (permissionMode !== "access" && permissionMode !== "access_mention") return fail("Choose Access or Access + Mention.");
      if (permissionMode === "access_mention" && (!accessRoles.length || !mentionRoles.length)) return fail("Access + Mention requires at least one access role and one mention role.");
      if (categoryId && !idPattern.test(categoryId)) return fail("Choose a valid category.");
      let resources: Awaited<ReturnType<typeof loadGuildResources>>;
      try { resources = await loadGuildResources(guildId); }
      catch { return fail("Could not verify this server's channels and roles. Check the bot's access.", 502); }
      if (categoryId && resources.channels.get(categoryId) !== 4) return fail("Choose a category from this server.");
      if ([...accessRoles, ...mentionRoles].some((roleId) => !resources.roles.has(roleId))) return fail("One or more selected roles do not belong to this server.");
      const panelExists = await db.query("SELECT 1 FROM ticket_panels WHERE guild_id=$1 AND panel_id=$2", [guildId, panelId]);
      if (!panelExists.rowCount) return fail("Panel not found.", 404);

      if (action === "type.create") {
        const created = await db.query(
          `INSERT INTO ticket_types (guild_id,panel_id,type_key,label,description,emoji,button_style,category_id,
            requirements,questions,access_role_ids,mention_role_ids,permission_mode,enabled,sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::text[],$12::text[],$13,$14,$15)
           RETURNING ticket_type_id`,
          [guildId, panelId, key, label, description, text(body.emoji, 20) || null, style, categoryId,
            JSON.stringify(requirements), JSON.stringify(qs), accessRoles, mentionRoles, permissionMode,
            body.enabled !== false, sortOrder],
        );
        return NextResponse.json({ ok: true, ticketTypeId: created.rows[0].ticket_type_id }, { status: 201 });
      }

      if (!uuidPattern.test(typeId)) return fail("Invalid ticket type.");
      const updated = await db.query(
        `UPDATE ticket_types SET type_key=$4,label=$5,description=$6,emoji=$7,button_style=$8,category_id=$9,
          requirements=$10::jsonb,questions=$11::jsonb,access_role_ids=$12::text[],mention_role_ids=$13::text[],
          permission_mode=$14,enabled=$15,sort_order=$16,updated_at=NOW()
         WHERE guild_id=$1 AND panel_id=$2 AND ticket_type_id=$3 RETURNING ticket_type_id`,
        [guildId, panelId, typeId, key, label, description, text(body.emoji, 20) || null, style, categoryId,
          JSON.stringify(requirements), JSON.stringify(qs), accessRoles, mentionRoles, permissionMode,
          body.enabled !== false, sortOrder],
      );
      if (!updated.rowCount) return fail("Ticket type not found.", 404);
      return NextResponse.json({ ok: true });
    }

    if (action === "type.delete") {
      const panelId = text(body.panel_id, 36);
      const typeId = text(body.ticket_type_id, 36);
      if (!uuidPattern.test(panelId) || !uuidPattern.test(typeId)) return fail("Invalid ticket type.");
      const active = await db.query(
        "SELECT 1 FROM tickets WHERE guild_id=$1 AND panel_id=$2 AND ticket_type_id=$3 AND status='open' LIMIT 1",
        [guildId, panelId, typeId],
      );
      if (active.rowCount) return fail("Close this ticket type's open tickets before deleting it.", 409);
      const removed = await db.query(
        "DELETE FROM ticket_types WHERE guild_id=$1 AND panel_id=$2 AND ticket_type_id=$3 RETURNING ticket_type_id",
        [guildId, panelId, typeId],
      );
      if (!removed.rowCount) return fail("Ticket type not found.", 404);
      return NextResponse.json({ ok: true });
    }

    return fail("Unknown ticket settings action.");
  } catch (error) {
    const pgError = error as { code?: string };
    if (pgError.code === "23505") return fail("A ticket type with that key already exists in this panel.", 409);
    if (pgError.code === "23514") return fail("The ticket settings do not satisfy the database rules.");
    console.error("[Chryna Dashboard] Ticket settings write failed:", error);
    return fail("Could not save ticket settings. Please try again.", 500);
  }
}
