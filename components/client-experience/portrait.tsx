"use client";
import { DashboardPhoto as Image } from "./dashboard-photo";
import {useState} from "react";
import styles from "./community.module.css";

export function Portrait({src,size=38,name="Member"}:{src?:string;size?:number;name?:string}) {
  const [broken,setBroken] = useState("");
  const initials=name.trim().split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()).join("")||"?";
  if (!src || broken===src) return <span role="img" aria-label={name+" profile placeholder"} className={styles.portraitFallback} style={{width:size,height:size,fontSize:Math.round(size*.34)}}>{initials}</span>;
  return <Image alt={name+" profile photo"} src={src} width={size} height={size} unoptimized={!src.startsWith("/qa-portraits/")}
    onError={()=>setBroken(src)}
    className={styles.portrait} style={{width:size,height:size}} />;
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
