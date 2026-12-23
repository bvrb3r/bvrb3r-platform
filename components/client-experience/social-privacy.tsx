"use client";
import { SocialLink } from "./social-link";
import {useState} from "react";
import type {Community} from "@/lib/community/model";

type Props={data:Community;busy:boolean;act:(op:string,id?:string,content?:string)=>Promise<boolean>};
export function SocialPrivacy({data,busy,act}:Props){
  const [notice,tell]=useState("");
  return <section aria-label="Social privacy" className="grid gap-4">
    <h2>Social privacy</h2>
    <button disabled={busy} aria-pressed={!!data.locked} onClick={()=>act("privacy_mode",undefined,data.locked?"no":"yes")}>
      Private posts · {data.locked?"On":"Off"}
    </button>
    <p>When private, only approved followers can see your social posts. Existing followers keep access until you remove them. Turning this off clears pending requests.</p>
    <button disabled={busy} aria-pressed={!!data.mentionsOn} onClick={()=>act("mention_setting",undefined,data.mentionsOn?"no":"yes")}>
      Mention alerts · {data.mentionsOn?"On":"Off"}
    </button>
    <h2>Follow a private account</h2>
    <form className="grid gap-2" onSubmit={async e=>{
      e.preventDefault();
      const form=e.currentTarget;
      tell("");
      if(await act("ask_follow",undefined,String(new FormData(form).get("handle")))){
        form.reset();
        tell("Eligible requests appear below. Check the exact username if you don’t see yours.");
      }
    }}>
      <label>Exact username<input name="handle" required maxLength={40} placeholder="@username" /></label>
      <button disabled={busy}>Request to follow</button>
      <p role="status">{notice}</p>
    </form>
    {data.followQueue?.map(c=><article key={c.id+String(c.incoming)}>
      <p>@{c.name} · {c.incoming?"Wants to follow you":"Request sent"}</p>
      {c.incoming?<><button disabled={busy} onClick={()=>act("approve_follow",c.id)}>Approve</button>
        <button disabled={busy} onClick={()=>act("deny_follow",c.id)}>Decline</button></>:
        <button disabled={busy} onClick={()=>act("withdraw_follow",c.id)}>Withdraw</button>}
    </article>)}
    <SocialLink href="?view=followers">Manage followers →</SocialLink>
  </section>;
}