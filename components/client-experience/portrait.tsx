"use client";
import Image from "next/image";
import {useState} from "react";

export function Portrait({src,size=38}:{src?:string;size?:number}) {
  const [broken,setBroken] = useState("");
  if (!src || broken===src) return null;
  return <Image alt="" src={src} width={size} height={size} unoptimized={!src.startsWith("/qa-portraits/")}
    onError={()=>setBroken(src)}
    style={{display:"inline-block",verticalAlign:"middle",width:size,height:size,margin:"0 8px 0 0",borderRadius:"50%",objectFit:"cover"}} />;
}

export function PhotoEditor({hasPhoto}:{hasPhoto:boolean}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function save(file?:File) {
    if(busy) return;
    if(file && file.size>3500000){ setError("Choose a photo under 3.5 MB.");return; }
    setBusy(true);
    setError("");
    try {
      const body=new FormData();
      if(file) body.set("photo",file);
      const response=await fetch("/api/community/portrait",file?{method:"POST",body}:{method:"DELETE"});
      if(!response.ok) throw Error();
      window.location.reload();
    }catch{setError("Photo change failed. Try again.");setBusy(false);}
  }
  return <details style={{marginLeft:0}}><summary>Profile photo</summary>
    <p>Choose a JPG, PNG or WebP up to 3.5 MB. Photos are cropped to a square.</p>
    <input aria-label="Choose profile photo" type="file" accept="image/jpeg,image/webp,image/png" disabled={busy}
      onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void save(file);}} />
    {hasPhoto && <button disabled={busy} onClick={()=>{if(window.confirm("Remove your profile photo?")) void save();}}>Remove photo</button>}
    {busy && <p role="status">Updating photo…</p>}{error && <p role="alert">{error}</p>}
  </details>;
}
