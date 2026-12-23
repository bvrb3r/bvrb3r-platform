"use client";
import { SocialLink } from "./social-link";
import {useState} from "react";
import type {Community} from "@/lib/community/model";

type Action=(op:string,id?:string,content?:string)=>Promise<boolean>;
export function Report({act,kind,id}:{act:Action;kind:string;id:string}){
  const [open,toggle]=useState(false);
  const [sent,mark]=useState(false);
  if(sent)return <span role="status">Report received. See Settings for updates.</span>;
  return <span>
    <button type="button" aria-expanded={open} onClick={()=>toggle(!open)}>Report {kind}</button>
    {open&&<span className="grid gap-2">Choose a reason to submit
      {["Spam","Harassment","Impersonation","Unsafe content","Other"].map(reason=>
        <button key={reason} type="button" onClick={async()=>{
          if(await act(kind==="post"?"report":"report_"+kind,id,reason))mark(true);
        }}>{reason}</button>)}
      <button type="button" onClick={()=>toggle(false)}>Cancel</button>
    </span>}
  </span>;
}
export function SafetyCenter({data,act}:{data:Community;act:Action}){
  const [error,warn]=useState("");
  return <section className="grid gap-4">
    <h2>Reports and appeals</h2>
    {!data.cases?.length&&<p>No reports or decisions.</p>}
    {data.cases?.map(c=><article key={c.id}>
      <strong>{c.mine?"Decision on your":"You reported a"} {c.kind} · {c.status}</strong>
      <p>Reference {c.id.slice(0,8)}</p>
      {c.reason&&<p>{c.reason}</p>}
      {c.mine&&c.status==="limited"&&<form onSubmit={async e=>{
        e.preventDefault();
        await act("appeal",c.id,String(new FormData(e.currentTarget).get("reason")));
      }}>
        <label>Why should this decision change?<textarea name="reason" minLength={5} maxLength={400} required/></label>
        <button>Submit appeal</button>
      </form>}
    </article>)}
    <h2>Your data</h2>
    <p>Download your profile text, post captions, comments, draft and messages you sent. Media files and other people’s messages are excluded.</p>
    <button onClick={async()=>{
      warn("");
      try{
        const response=await fetch("/api/community/export",{method:"POST"});
        if(!response.ok||!response.headers.get("content-type")?.includes("application/json"))throw Error();
        const link=document.createElement("a");
        link.href=URL.createObjectURL(await response.blob());
        link.download="my-social-text.json";
        link.click();
        window.setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      }catch{warn("Download failed. Check your session and try again.");}
    }}>Download my social text</button>
    {error&&<p role="alert">{error}</p>}
    <SocialLink href="/dashboard/account/privacy">Full export, deactivation or deletion →</SocialLink>
  </section>;
}