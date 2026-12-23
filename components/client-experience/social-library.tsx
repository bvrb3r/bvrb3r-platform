"use client";
import { SocialLink } from "./social-link";
import { useState, useEffect } from "react";
import styles from "./community.module.css";

export function SavedLibrary({names,term,act,busy}:{
  names:string[];term:string;busy:boolean;act:(op:string,target?:string,value?:string)=>Promise<boolean>
}){
  const all="?view=saved";
  const href=(q:string): `?${string}`=>`${all}&q=${encodeURIComponent(q)}`;
  return <>
    <h1>Saved posts</h1>
    <p>Only you can see your collections. Give a saved post a collection name to organize it.</p>
    <div className={styles.row}>
      <SocialLink href={all} aria-current={!term?"page":undefined}>All saved</SocialLink>
      {names.map(n=><SocialLink key={n} href={href(n)} aria-current={n===term?"page":undefined}>{n}</SocialLink>)}
    </div>
    {term && names.includes(term) && <details style={{marginLeft:0}}>
      <summary>Manage {term}</summary>
      <form onSubmit={async e=>{
        e.preventDefault();
        const n=String(new FormData(e.currentTarget).get("name")).trim();
        if(n && !names.includes(n) && await act("rename_collection",undefined,n)) location.assign(href(n));
      }}>
        <input aria-label="New collection name" maxLength={48} required name="name" placeholder="Choose an unused name" />
        <button disabled={busy}>Rename</button>
      </form>
      <button disabled={busy} onClick={async()=>{
        if(confirm("Remove this collection? Your posts will stay saved.") && await act("remove_collection")) location.assign(all);
      }}>Remove collection</button>
    </details>}
  </>;
}

export function SearchTools({viewer,term,filter,onFilter}:{
  viewer:string;term:string;filter:string;onFilter:(filter:string)=>void
}){
  const [recent,setRecent]=useState<string[]>([]);
  const key="community-recent:"+viewer;
  useEffect(()=>{
    if(!viewer)return;
    try{
      const previous:unknown=JSON.parse(sessionStorage.getItem(key)??"[]");
      const safe=Array.isArray(previous)?previous.filter(v=>typeof v==="string" && v.length<=80):[];
      const list=term?[term,...safe.filter(v=>v!==term)].slice(0,5):safe;
      setRecent(list);
      sessionStorage.setItem(key,JSON.stringify(list));
    }catch{setRecent([])}
  },[key,term,viewer]);
  return <>
    {term && <div className={styles.row} aria-label="Result type">
      {["All","People","Posts"].map(v=><button key={v} aria-pressed={filter===v} onClick={()=>onFilter(v)}>{v}</button>)}
    </div>}
    {!term && viewer && recent.length>0 && <section aria-label="Recent searches">
      <h2>Recent searches in this tab</h2>
      <div className={styles.row}>
        {recent.map(v=><SocialLink key={v} href={`?view=discover&q=${encodeURIComponent(v)}`}>{v}</SocialLink>)}
        <button onClick={()=>{try{sessionStorage.removeItem(key)}finally{setRecent([])}}}>Clear history</button>
      </div>
    </section>}
  </>;
}
