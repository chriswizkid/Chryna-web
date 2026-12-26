import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { enqueueSyncJob, recordAuditLog } from "@/lib/audit-sync";
import { getDiscordBotToken } from "@/lib/integration-config";
import { requireGuildAccess } from "@/lib/require-guild-access";

export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{guildId:string}>};
const snowflake=/^\d{17,20}$/;
const fail=(message:string,status=400)=>NextResponse.json({error:message},{status});
async function authorised(guildId:string){
 const result=await requireGuildAccess(guildId);
 if("response" in result)return {response:result.response};
 if(!result.access.canManageGuild&&!result.access.canManageBot)return {response:fail("You cannot manage custom commands.",403)};
 return {access:result.access,userId:result.session.user.id};
}
async function getPlan(guildId:string){
 const db=getDb();
 await db.query("INSERT INTO guild_entitlements (guild_id) VALUES ($1) ON CONFLICT (guild_id) DO NOTHING",[guildId]);
 const result=await db.query("SELECT plan FROM guild_entitlements WHERE guild_id=$1",[guildId]);
 return result.rows[0]?.plan==="premium"?"premium":"free";
}
async function validateResources(guildId:string,roleIds:string[],channelId:string){
 const token=getDiscordBotToken();
 if(!token)throw new Error("The Chryna bot token is not configured.");
 const headers={Authorization:"Bot "+token};
 const [rolesRes,channelsRes]=await Promise.all([
  fetch("https://discord.com/api/v10/guilds/"+guildId+"/roles",{headers,cache:"no-store"}),
  fetch("https://discord.com/api/v10/guilds/"+guildId+"/channels",{headers,cache:"no-store"})
 ]);
 if(!rolesRes.ok||!channelsRes.ok)throw new Error("Could not verify server roles and channels.");
 const roles=await rolesRes.json() as Array<{id:string;managed:boolean}>;
 const channels=await channelsRes.json() as Array<{id:string;type:number}>;
 if(roleIds.some(id=>!roles.some(role=>role.id===id&&!role.managed)))throw new Error("A selected role is invalid or managed.");
 if(channelId&&!channels.some(channel=>channel.id===channelId&&channel.type===0))throw new Error("Choose a text channel from this server.");
}

export async function GET(_request:Request,{params}:Context){
 const {guildId}=await params;const auth=await authorised(guildId);if("response" in auth)return auth.response;
 try{
  const [result,plan]=await Promise.all([
   getDb().query("SELECT id,name,description,definition,enabled,run_count,last_run_at,last_error,created_at,updated_at FROM custom_commands WHERE guild_id=$1 ORDER BY updated_at DESC",[guildId]),
   getPlan(guildId)
  ]);
  const limit=plan==="premium"?100:25;
  return NextResponse.json({commands:result.rows,plan,limit,used:result.rows.length},{headers:{"Cache-Control":"no-store"}});
 }catch(error){console.error("[Chryna Dashboard] Custom commands read failed:",error);return fail("Could not load custom commands.",500);}
}

export async function POST(request:Request,{params}:Context){
 const {guildId}=await params;const auth=await authorised(guildId);if("response" in auth)return auth.response;
 let body:Record<string,unknown>;try{body=await request.json();}catch{return fail("Invalid request body.");}
 const id=Number(body.id)||null;
 const trigger=typeof body.trigger==="string"?body.trigger.trim(): "";
 const displayName=typeof body.displayName==="string"?body.displayName.trim().slice(0,100):"";
 const response=typeof body.response==="string"?body.response:"";
 if(!/^[a-zA-Z0-9_-]{1,32}$/.test(trigger))return fail("Trigger must be 1–32 letters, numbers, underscores or hyphens.");
 if(response.length>10000)return fail("Responses are limited to 10,000 characters.");
 const roleIds=(value:unknown)=>Array.isArray(value)?[...new Set(value.map(String))].filter(x=>snowflake.test(x)).slice(0,25):[];
 const requiredRoleIds=roleIds(body.requiredRoleIds),ignoredRoleIds=roleIds(body.ignoredRoleIds);
 const actionRaw=body.action&&typeof body.action==="object"?body.action as Record<string,unknown>:{};
 const actionType=["none","add_role","remove_role"].includes(String(actionRaw.type))?String(actionRaw.type):"none";
 const actionRoleId=typeof actionRaw.roleId==="string"?actionRaw.roleId:"";
 if(actionType!=="none"&&!snowflake.test(actionRoleId))return fail("Choose a valid role for this command action.");
 const redirectErrorChannelId=typeof body.redirectErrorChannelId==="string"?body.redirectErrorChannelId:"";
 if(redirectErrorChannelId&&!snowflake.test(redirectErrorChannelId))return fail("Choose a valid error destination channel.");
 const definition={
  trigger,displayName,response,
  caseSensitive:body.caseSensitive===true,
  enabled:body.enabled!==false,
  group:typeof body.group==="string"?body.group.trim().slice(0,60):"",
  outputErrorAsResponse:body.outputErrorAsResponse!==false,
  redirectErrorChannelId,
  requiredRoleIds,ignoredRoleIds,
  cooldownSeconds:Math.max(0,Math.min(3600,Number(body.cooldownSeconds)||0)),
  action:{type:actionType,roleId:actionType==="none"?null:actionRoleId}
 };
 try{
  const plan=await getPlan(guildId),limit=plan==="premium"?100:25,db=getDb();
  const count=await db.query("SELECT count(*)::int AS count FROM custom_commands WHERE guild_id=$1",[guildId]);
  if(!id&&Number(count.rows[0]?.count||0)>=limit)return fail("This server has reached its "+limit+" custom command limit.",409);
  await validateResources(guildId,[...requiredRoleIds,...ignoredRoleIds,...(actionType==="none"?[]:[actionRoleId])],redirectErrorChannelId);
  if(id){
   const result=await db.query("UPDATE custom_commands SET name=$3,description=$4,definition=$5::jsonb,enabled=$6,updated_at=NOW() WHERE id=$1 AND guild_id=$2 RETURNING id",[id,guildId,trigger,displayName||null,JSON.stringify(definition),definition.enabled]);
   if(!result.rowCount)return fail("Custom command not found.",404);
  }else{
   await db.query("INSERT INTO custom_commands (guild_id,name,description,definition,enabled) VALUES ($1,$2,$3,$4::jsonb,$5)",[guildId,trigger,displayName||null,JSON.stringify(definition),definition.enabled]);
  }
  const sync=await enqueueSyncJob({guildId,resource:"custom_commands",action:id?"update":"create",payload:{id:id??undefined,trigger,enabled:definition.enabled},actorId:auth.userId});
  await recordAuditLog({guildId,actorId:auth.userId,action:id?"custom_command.update":"custom_command.create",target:trigger});
  return NextResponse.json({ok:true,syncStatus:sync.status});
 }catch(error){
  const message=error instanceof Error?error.message:"Could not save custom command.";
  if(message.includes("custom_commands_guild_id_name_key"))return fail("A command with that trigger already exists.");
  console.error("[Chryna Dashboard] Custom command save failed:",error);return fail(message,502);
 }
}

export async function DELETE(request:Request,{params}:Context){
 const {guildId}=await params;const auth=await authorised(guildId);if("response" in auth)return auth.response;
 const id=Number(new URL(request.url).searchParams.get("id"));
 if(!Number.isSafeInteger(id)||id<1)return fail("Choose a valid command.");
 try{
  const result=await getDb().query("DELETE FROM custom_commands WHERE guild_id=$1 AND id=$2 RETURNING id",[guildId,id]);
  if(!result.rowCount)return fail("Custom command not found.",404);
  const sync=await enqueueSyncJob({guildId,resource:"custom_commands",action:"delete",payload:{id},actorId:auth.userId});
  await recordAuditLog({guildId,actorId:auth.userId,action:"custom_command.delete",target:String(id)});
  return NextResponse.json({ok:true,syncStatus:sync.status});
 }catch(error){console.error("[Chryna Dashboard] Custom command delete failed:",error);return fail("Could not delete this command.",500);}
}
