"use client";
import {useState} from "react";

export function AgeCheck({initial}:{initial:string}) {
  const [status,setStatus]=useState(initial);
  const [busy,setBusy]=useState(false);
  if(status==="paused")return <main className="account-flow page-shell mx-auto grid max-w-md content-center gap-4 min-h-dvh p-6">
    <h1>Social access is paused</h1>
    <p>Review your account status and available restoration options.</p>
    <a href="/dashboard/account/privacy">Open account privacy →</a>
  </main>;
  return <main className="account-flow page-shell mx-auto grid max-w-md content-center gap-4 min-h-dvh p-6">
    <h1 className="text-2xl font-semibold">BVRB3R is for adults 18+</h1>
    {status==="underage" ? <p role="alert">You must be at least 18 to join. If this is a mistake, contact support for review.</p> :
    status==="inactive" || status==="unavailable" ? <>
      <p>We couldn’t confirm account access. Check your contact verification and try again.</p>
      <button onClick={()=>location.reload()}>Retry</button></> :
    <form className="grid gap-4 py-4" onSubmit={async e=>{
      e.preventDefault();
      if(busy)return;
      const date=new FormData(e.currentTarget).get("date");
      setBusy(true);
      try{
        const response=await fetch("/api/community/age",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({date})});
        if(!response.ok)throw Error();
        const result=await response.json();
        if(result.status==="eligible")location.reload();
        else setStatus(result.status);
      }catch{setStatus("error");}finally{setBusy(false);}
    }}>
      <p>We save only the result of this check. Your birthday won’t appear on your profile. Check the date carefully. You can’t change your answer here.</p>
      <label className="grid gap-2">Date of birth<input required className="rounded-lg border bg-transparent p-3" type="date" name="date" min="1900-01-01" autoComplete="bday"/></label>
      {status==="error"&&<p role="alert">Check the date and your connection, then try again.</p>}
      <button className="w-full rounded-full bg-lime-300 p-3 font-semibold text-black" disabled={busy}>{busy?"Checking…":"Confirm and continue"}</button>
    </form>}
  </main>;
}