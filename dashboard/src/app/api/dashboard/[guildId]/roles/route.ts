import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { enqueueSyncJob, recordAuditLog } from "@/lib/audit-sync";
import { getDiscordBotToken } from "@/lib/integration-config";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ guildId: string }> };
const snowflake = /^\d{17,20}$/;
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

async function authorise(guildId: string) {
  const result = await requireGuildAccess(guildId);
  if ("response" in result) return { response: result.response };
  if (!result.access.canManageGuild && !result.access.canManageBot) return { response: fail("You cannot manage roles for this server.", 403) };
  return { access: result.access, userId: result.session.user.id };
}
async function resources(guildId: string, includeMembers = true) {
  const token = getDiscordBotToken();
  if (!token) throw new Error("The Chryna bot token is not configured.");
  const headers = { Authorization: "Bot " + token };
  const [rolesResponse, userResponse] = await Promise.all([
    fetch("https://discord.com/api/v10/guilds/" + guildId + "/roles", { headers, cache: "no-store" }),
    fetch("https://discord.com/api/v10/users/@me", { headers, cache: "no-store" }),
  ]);
  if (!rolesResponse.ok || !userResponse.ok) throw new Error("Could not verify this server's roles.");
  const roles = await rolesResponse.json() as Array<{ id:string; name:string; position:number; managed:boolean }>;
  const botUser = await userResponse.json() as { id:string };
  const memberResponse = await fetch("https://discord.com/api/v10/guilds/" + guildId + "/members/" + botUser.id, { headers, cache:"no-store" });
  if (!memberResponse.ok) throw new Error("Could not read Chryna's server role.");
  const botMember = await memberResponse.json() as { roles:string[] };
  const highest = Math.max(0,...roles.filter(role=>botMember.roles.includes(role.id)).map(role=>role.position));
  let members: Array<{user:{id:string;username:string;global_name?:string|null;bot?:boolean};nick?:string|null}> = [];
  if (includeMembers) {
    const memberResponse=await fetch("https://discord.com/api/v10/guilds/"+guildId+"/members?limit=1000",{headers,cache:"no-store"});
    if(!memberResponse.ok) throw new Error("Could not load the server member list. Check the bot's Server Members intent.");
    members=await memberResponse.json() as typeof members;
  }
  return {
    roles:roles.filter(role=>!role.managed && role.position < highest).sort((a,b)=>b.position-a.position).map(role=>({id:role.id,name:role.name})),
    roleIds:new Set(roles.map(role=>role.id)),
    members:members.filter(member=>!member.user.bot).map(member=>({id:member.user.id,name:member.nick||member.user.global_name||member.user.username,username:member.user.username}))
  };
}

export async function GET(_request:Request,{params}:Context) {
  const {guildId}=await params;
  const auth=await authorise(guildId); if("response" in auth) return auth.response;
  try {
    const db=getDb();
    await db.query("INSERT INTO guild_entitlements (guild_id) VALUES ($1) ON CONFLICT (guild_id) DO NOTHING",[guildId]);
    const [config,entitlement,server]=await Promise.all([
      db.query("SELECT role_automation,role_manager_ids FROM guild_configs WHERE guild_id=$1 LIMIT 1",[guildId]),
      db.query("SELECT plan FROM guild_entitlements WHERE guild_id=$1 LIMIT 1",[guildId]),
      resources(guildId),
    ]);
    return NextResponse.json({
      automation:config.rows[0]?.role_automation ?? {joinRoleId:null,boostRoleId:null,secondBoostRoleId:null},
      roleManagerIds:config.rows[0]?.role_manager_ids ?? [],
      plan:entitlement.rows[0]?.plan ?? "free",
      managerLimit:entitlement.rows[0]?.plan === "premium" ? 12 : 6,
      roles:server.roles,
      members:server.members,
    },{headers:{"Cache-Control":"no-store"}});
  } catch(error) {
    console.error("[Chryna Dashboard] Role settings read failed:",error);
    return fail(error instanceof Error ? error.message : "Could not load role settings.",502);
  }
}

export async function POST(request:Request,{params}:Context) {
  const {guildId}=await params;
  const auth=await authorise(guildId); if("response" in auth) return auth.response;
  let body:Record<string,unknown>; try{body=await request.json();}catch{return fail("Invalid request body.");}
  const automationRaw=body.automation && typeof body.automation==="object" ? body.automation as Record<string,unknown> : {};
  const automation={
    joinRoleId:typeof automationRaw.joinRoleId==="string" && automationRaw.joinRoleId ? automationRaw.joinRoleId : null,
    boostRoleId:typeof automationRaw.boostRoleId==="string" && automationRaw.boostRoleId ? automationRaw.boostRoleId : null,
    secondBoostRoleId:typeof automationRaw.secondBoostRoleId==="string" && automationRaw.secondBoostRoleId ? automationRaw.secondBoostRoleId : null,
  };
  const managerIds=Array.isArray(body.roleManagerIds) ? [...new Set(body.roleManagerIds.map(String))] : [];
  if(managerIds.length>12 || managerIds.some(id=>!snowflake.test(id))) return fail("Select up to the allowed number of valid members.");
  if(Object.values(automation).some(id=>id && !snowflake.test(id))) return fail("Choose valid roles.");
  try {
    const db=getDb();
    await db.query("INSERT INTO guild_entitlements (guild_id) VALUES ($1) ON CONFLICT (guild_id) DO NOTHING",[guildId]);
    const entitlement=await db.query("SELECT plan FROM guild_entitlements WHERE guild_id=$1 LIMIT 1",[guildId]);
    const limit=entitlement.rows[0]?.plan==="premium"?12:6;
    if(managerIds.length>limit) return fail("Your current plan allows up to "+limit+" role managers.");
    const server=await resources(guildId,false);
    const selectedRoles=Object.values(automation).filter((id):id is string=>Boolean(id));
    if(selectedRoles.some(id=>!server.roleIds.has(id) || !server.roles.some(role=>role.id===id))) return fail("Choose roles below Chryna's highest role. Managed and higher roles cannot be assigned.");
    const token=getDiscordBotToken();
    if(!token) return fail("The Chryna bot token is not configured.",503);
    const members=await Promise.all(managerIds.map(async id=>{
      const response=await fetch("https://discord.com/api/v10/guilds/"+guildId+"/members/"+id,{headers:{Authorization:"Bot "+token},cache:"no-store"});
      return response.ok;
    }));
    if(members.some(ok=>!ok)) return fail("One or more selected role managers are not members of this server.");
    await db.query("INSERT INTO guild_configs (guild_id) VALUES ($1) ON CONFLICT (guild_id) DO NOTHING",[guildId]);
    await db.query("UPDATE guild_configs SET role_automation=$2::jsonb,role_manager_ids=$3::jsonb,updated_at=NOW() WHERE guild_id=$1",[guildId,JSON.stringify(automation),JSON.stringify(managerIds)]);
    const sync = await enqueueSyncJob({ guildId, resource: "roles", action: "automation.update", payload: { automation, roleManagerIds: managerIds }, actorId: auth.userId });
    await recordAuditLog({ guildId, actorId: auth.userId, action: "roles.update", target: `${managerIds.length} managers` });
    return NextResponse.json({ok:true,automation,roleManagerIds:managerIds,managerLimit:limit,syncStatus:sync.status});
  } catch(error) {
    console.error("[Chryna Dashboard] Role settings save failed:",error);
    return fail("Could not save role settings. Check that Chryna can access this server.",502);
  }
}
