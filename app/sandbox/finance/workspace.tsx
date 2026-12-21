"use client";
import {useState,useRef} from "react";
import Link from "next/link";
import styles from "./workspace.module.css";

type Ticket={
  id:string;reason:string;party:string;decision:string;version:string;opened:string;
  hold:boolean;verified:boolean;independent:boolean;approved:boolean;contract:boolean;
  refund:number;fee:number;assigned:number;credit:number;reversed:number;reversalDue:number;exposure:number|null;
  notes:{action:string;body:string;at:string}[];
};
type View={
  mode:"architect"|"barber";cases:Ticket[];
  payouts:{amount:number;type:string;status:string;at:string}[];
  summary:{pending?:number;available?:number;summary?:{unassigned:number}}|null;
};
const money=(n:number)=>new Intl.NumberFormat("en-US",{currency:"USD",style:"currency"}).format(n/100);
const date=(s:string)=>new Date(s).toLocaleString("en-US",{timeZone:"America/New_York",month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"});
const label=(s:string)=>s.replaceAll("_"," ");
const actions:Record<string,string>={evidence:"Submit evidence",verify:"Record evidence check",approve:"Approve responsibility",
  deny:"Deny responsibility",appeal:"Submit appeal",uphold:"Uphold decision",overturn:"Overturn decision"};
function choices(c:Ticket,admin:boolean){
  if(!admin)return ["pending","appeal"].includes(c.decision)?["evidence"]:["approve","deny"].includes(c.decision)?["appeal"]:[];
  if(!["pending","appeal"].includes(c.decision) || (c.decision==="appeal"&&!c.independent))return [];
  if(!c.verified)return ["verify"];
  if(c.decision==="appeal")return c.approved?["uphold","overturn"]:["overturn"];
  if(["investigate","cancellation_review"].includes(c.party)||(!c.contract&&c.party!=="platform"))return ["deny"];
  return ["approve","deny"];
}
export function Workspace({initial,submit}:{initial:View;submit:(input:unknown)=>Promise<{data?:View;error?:string}>}){
  const [view,setView]=useState(initial);
  const [id,setId]=useState(initial.cases[0]?.id);
  const [body,setBody]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [filter,setFilter]=useState(false);
  const lock=useRef(false);
  const last=useRef({payload:"",request:""});
  const admin=view.mode==="architect";
  const list=view.cases.filter(c=>!filter||c.hold);
  const active=list.find(c=>c.id===id)??list[0];
  const total=(key:"assigned"|"exposure"|"credit"|"reversalDue")=>money(view.cases.reduce((sum,c)=>sum+(c[key]??0),0));
  const stats=admin?[["Open holds",view.cases.filter(c=>c.hold).length],["Fee exposure",total("exposure")],["Reversal due",total("reversalDue")],["Credit due",total("credit")]]:
    [["Available",money(view.summary?.available??0)],["Pending",money(view.summary?.pending??0)],["Under review",total("assigned")],["Credit due",total("credit")]];
  async function send(action:string){
    if(lock.current||!active||body.trim().length<8)return;
    lock.current=true;setBusy(true);setMessage("");
    const data={ticket:active.id,version:active.version,action,body:body.trim()};
    const payload=JSON.stringify(data);
    try{
      if(last.current.payload!==payload)last.current={payload,request:crypto.randomUUID()};
      const res=await submit({...data,request:last.current.request});
      if(!res.data){setMessage(res.error??"Refresh to verify this change.");return;}
      setView(res.data);setBody("");setMessage("Saved in the sandbox.");
    }catch{setMessage("Unable to confirm. Retry the same action or refresh to check.");}
    finally{lock.current=false;setBusy(false);}
  }
  return <main className={styles.page}>
    <header><Link href={admin?"/architect/money":"/dashboard/barber/more"}>← BVRB3R</Link><span>Sandbox · USD</span></header>
    <h1>{admin?"Architect Resolution Center":"Barber Financial Center"}</h1>
    <p>Simulation only. No money moves. All times Eastern.</p>
    <div className={styles.stats}>{stats.map(([title,value])=><section key={title}><small>{title}</small><strong>{value}</strong></section>)}</div>
    {admin&&<p>Last close · Unassigned refunds {view.summary?.summary?.unassigned??"unavailable"}</p>}
    <div className={styles.grid}>
      <section><h2>{admin?"Investigations":"Refunds & appeals"}</h2>
        <button disabled={busy} aria-pressed={filter} onClick={()=>{setFilter(!filter);setBody("");setMessage("");}}>{filter?"Show all":"Holds only"}</button>
        {!list.length&&<p>No matching cases.</p>}
        {list.map(c=><button key={c.id} className={styles.item} aria-pressed={c.id===active?.id} disabled={busy}
          onClick={()=>{setId(c.id);setBody("");setMessage("");}}>
          {label(c.reason)} · {money(c.refund)}<small>{label(c.decision)} · {c.id.slice(0,8)}</small>
        </button>)}
      </section>
      <section><div role="status">{message}</div>
        {active?<><h2>{label(active.reason)} · {money(active.refund)}</h2><small>{date(active.opened)} · {active.hold?"On hold":label(active.decision)}</small>
          <dl>{[["Suggested responsibility",label(active.party)],["Processing expense",money(active.fee)],["Potential recovery",money(active.assigned)],
            ["Reversed",money(active.reversed)],["Credit due",money(active.credit)]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {admin&&<p>Agreement reference {active.contract?"on file":"missing"}. Confirm the agreement and supporting facts before a decision.</p>}
          <h3>Case history</h3>
          {!active.notes.length&&<p>No statements yet.</p>}
          {active.notes.map((n,i)=><article key={i}><small>{actions[n.action]} · {date(n.at)}</small>{n.body}</article>)}
          {admin&&active.decision==="appeal"&&!active.independent&&<p>Another reviewer must decide this appeal.</p>}
          {choices(active,admin).length>0&&<>
            <label htmlFor="statement">{admin?"Review findings":"Your statement or evidence reference"}</label>
            <textarea id="statement" disabled={busy} value={body} maxLength={1500} onChange={e=>setBody(e.target.value)} />
            <small>8–1,500 characters. Use synthetic details only. Decisions are shared with the barber.</small>
            {choices(active,admin).map(a=><button key={a} className={styles.primary} disabled={busy||body.trim().length<8} onClick={()=>send(a)}>{actions[a]}</button>)}
          </>}
        </>:<p>Select a case to view its history.</p>}
      </section>
    </div>
    {!admin&&<section><h2>Payout history</h2>{view.payouts.length===0?<p>No payout activity.</p>:view.payouts.map((x,i)=>
      <article key={i}>{label(x.type)} · {money(x.amount)} · {label(x.status)}<small>{date(x.at)}</small></article>)}</section>}
  </main>;
}
