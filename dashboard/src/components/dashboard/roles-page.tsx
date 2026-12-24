"use client";
import { useCallback,useEffect,useState } from "react";
import { CheckCircle2,RefreshCw,Save,Users } from "lucide-react";

type Role={id:string;name:string};
type Member={id:string;name:string;username:string};
type Data={automation:{joinRoleId:string|null;boostRoleId:string|null;secondBoostRoleId:string|null};roleManagerIds:string[];plan:string;managerLimit:number;roles:Role[];members:Member[]};
const empty:Data={automation:{joinRoleId:null,boostRoleId:null,secondBoostRoleId:null},roleManagerIds:[],plan:"free",managerLimit:6,roles:[],members:[]};

export default function RolesPage({guildId}:{guildId:string}){
 const [data,setData]=useState<Data>(empty),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  setError("");
  try{const response=await fetch("/api/dashboard/"+guildId+"/roles",{cache:"no-store"});const json=await response.json();if(!response.ok)throw new Error(json.error||"Could not load role settings.");setData({...empty,...json,automation:{...empty.automation,...json.automation}});}
  catch(e){setError(e instanceof Error?e.message:"Could not load role settings.");}
  finally{setLoading(false);}
 },[guildId]);
 useEffect(()=>{void Promise.resolve().then(load);},[load]);
 function setAuto(key:keyof Data["automation"],value:string){setData(old=>({...old,automation:{...old.automation,[key]:value||null}}));setNotice("");}
 async function save(){
  setSaving(true);setError("");setNotice("");
  try{const response=await fetch("/api/dashboard/"+guildId+"/roles",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({automation:data.automation,roleManagerIds:data.roleManagerIds})});const json=await response.json();if(!response.ok)throw new Error(json.error||"Could not save role settings.");setNotice("Role settings saved. Chryna will apply the selected automation.");}
  catch(e){setError(e instanceof Error?e.message:"Could not save role settings.");}
  finally{setSaving(false);}
 }
 if(loading)return <section className="panel placeholder-panel"><RefreshCw size={20} className="servers-spinner"/><h3>Loading role settings</h3></section>;
 const roleSelect=(label:string,key:keyof Data["automation"]) => <label className="role-setting-field"><span>{label}</span><select value={data.automation[key]||""} onChange={e=>setAuto(key,e.target.value)}><option value="">None — disabled</option>{data.roles.map(role=><option key={role.id} value={role.id}>{role.name}</option>)}</select></label>;
 return <div className="roles-dashboard-content">
  <div className="section-heading"><div><h3>Roles &amp; members</h3><p>Choose automatic role assignments and trusted role managers.</p></div><button className="subtle-button" onClick={()=>{setLoading(true);void load();}}><RefreshCw size={15}/> Refresh</button></div>
  {error&&<p className="ticket-panel-error">{error}</p>}{notice&&<p className="ticket-panel-sync"><CheckCircle2 size={14}/>{notice}</p>}
  <section className="panel role-settings-card"><div className="panel-heading"><div><h3>Automatic roles</h3><p>Leave any action set to None to keep it disabled.</p></div><Users size={18}/></div>
   {roleSelect("When a member joins", "joinRoleId")}
   {roleSelect("When a member boosts the server", "boostRoleId")}
   {roleSelect("When a member's second boost is recorded", "secondBoostRoleId")}
   <p className="automod-note">Boost milestone tracking starts when Chryna is online and receives the boost event. Discord does not expose a reliable historical per-member boost total, so earlier boosts cannot be counted automatically.</p>
  </section>
  <section className="panel role-settings-card"><div className="panel-heading"><div><h3>Role managers</h3><p>Selected members can use Chryna&apos;s <code>-role add</code> and <code>-role remove</code> commands without receiving Discord&apos;s Manage Roles permission.</p></div><span className="automod-status active">{data.roleManagerIds.length}/{data.managerLimit}</span></div>
   <label className="role-setting-field"><span>Authorized members ({data.plan==="premium"?"Premium":"Normal"} plan)</span><select multiple size={Math.min(8,Math.max(4,data.members.length))} value={data.roleManagerIds} onChange={e=>{const ids=Array.from(e.target.selectedOptions).map(o=>o.value);setData(old=>({...old,roleManagerIds:ids.slice(0,data.managerLimit)}));setNotice("");}}>{data.members.map(member=><option key={member.id} value={member.id}>{member.name} (@{member.username})</option>)}</select><small>Hold Ctrl (Windows) or Command (Mac) to select multiple members. Up to {data.managerLimit} are allowed. The list includes the first 1,000 members returned by Discord.</small></label>
   <p className="automod-note">Role managers can only affect members and roles that Chryna itself can manage. The server owner and roles above Chryna&apos;s highest role remain protected.</p>
  </section>
  <div className="section-actions"><button className="primary-button" onClick={save} disabled={saving}><Save size={15}/>{saving?"Saving…":"Save role settings"}</button></div>
 </div>;
}
