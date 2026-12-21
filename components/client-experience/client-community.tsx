"use client";
import Image from "next/image";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {Bell,Bookmark,Heart,Home,MessageCircle,Plus,Search,Send,Store,UserRound} from "lucide-react";
import type {Community,Entry} from "@/lib/community/model";
import styles from "./community.module.css";

const root="/dashboard/client";
const tabs=[["Home","home",Home],["Discover","discover",Search],["Create","create",Plus],["Activity","activity",Bell],["Profile","profile",UserRound]] as const;
function Pole(){
 return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="8" y="5" width="8" height="14" rx="1"/><path d="M7 3h10M7 21h10M8 12l8-6M8 18l8-6"/></svg>
}
function Mark({kind}:{kind:"barber"|"shop"}){
 return <span className={kind==="barber"?styles.blue:styles.gold} title={kind==="barber"?"Approved barber":"Approved shop owner"}>{kind==="barber"?<Pole/>:<Store size={21}/>}</span>
}
export function ClientCommunity({name,initial,view,subject=null,page=0}:{subject?:string|null;page?:number;name:string;initial:Community|null;view:string}){
 const [data,set]=useState(initial),[busy,lock]=useState(false),[error,warn]=useState("");
 const [query,search]=useState(""),[story,show]=useState("");
 const [compose,format]=useState("post");
 useEffect(()=>{set(initial);warn("");show("")},[initial,view]);
 const revision=useRef(0);
 const person=data?.person;
 const items=data?.posts??[];
 const feedView=["home","nearby","following"].includes(view);
 const alerts=data?.events.filter(e=>!data.readThrough||Date.parse(e.created)>Date.parse(data.readThrough)).length??0;
 useEffect(()=>{
   if(!initial||busy||!["chat","inbox","notifications","home","nearby","following","member","profile","post","saved"].includes(view))return;
   const controller=new AbortController();
   const refresh=async()=>{
     if(document.hidden)return;
     const current=++revision.current;
     const f=new FormData();
     f.set("op",view==="chat"&&subject?"seen":"read");
     f.set("view",view);f.set("page",String(page));
     if(subject){f.set("id",subject);f.set("target",subject)}
     try{
       const r=await fetch("/api/community",{method:"POST",body:f,signal:controller.signal});
       if(r.status===403){set(null);return}
       if(!r.ok)throw Error();
       const updated=await r.json();
       if(current===revision.current&&!controller.signal.aborted)set(updated);
     }catch{if(!controller.signal.aborted)warn("Refresh failed. Check your connection.")}
   };
   if(view==="chat")void refresh();
   const timer=setInterval(refresh,view==="chat"?12000:180000);
   document.addEventListener("visibilitychange",refresh);
   return ()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",refresh)};
 },[initial,busy,page,view,subject]);
 const initials=name.split(" ").map(n=>n[0]).join("").slice(0,2);
 async function act(op:string,target?:string,content="",form=new FormData()){
   if(busy)return false;
   ++revision.current;lock(true);warn("");
   form.set("view",view);form.set("page",String(page));if(subject)form.set("id",subject);
   form.set("op",op); if(target)form.set("target",target);form.set("content",content);
   try{
     const r=await fetch("/api/community",{method:"POST",body:form});
     if(!r.ok)throw Error();
     set(await r.json());return true;
   }catch{warn("Could not save. Check your connection and try again.");return false}
   finally{lock(false)}
 }
 function card(p:Entry){
   const profile=p.mine?"?view=profile":"?view=member&id="+p.author;
   return <article key={p.id} id={"post-"+p.id}>
    <div className={styles.row}><a href={profile}><strong>{p.mine?name:p.name}</strong></a>
     {p.badges.barber&&<a aria-label="Barber profile" href={profile}><Mark kind="barber"/></a>}{p.badges.shop&&<a aria-label="Shop profile" href={profile}><Mark kind="shop"/></a>}
     {!p.mine&&<button onClick={()=>act(p.following?"unfollow":"follow",p.author)}>{p.following?"Following":"Follow"}</button>}
     <details><summary aria-label="Post options">•••</summary>
       {p.mine?<button onClick={()=>confirm("Delete this post?")&&act("delete",p.id)}>Delete</button>:<>
       <button onClick={()=>act("report",p.id)}>Report</button>
       <button onClick={()=>act("mute",p.author)}>Mute</button>
       <button onClick={()=>act("block",p.author)}>Block</button></>}
     </details>
    </div>
    {p.media&&(p.video?<video controls playsInline src={p.media}/>:<Image unoptimized width={960} height={960} style={{height:"auto"}} src={p.media} alt={p.body.slice(0,140)}/>)}
    <p>{p.body}</p>
    <div className={styles.row}>
     <button aria-label="Like" aria-pressed={p.liked} onClick={()=>act(p.liked?"unlike":"like",p.id)}><Heart fill={p.liked?"#db163c":"none"}/> {p.likes}</button>
     <button aria-label="Comment" onClick={()=>document.getElementById("reply-"+p.id)?.focus()}><MessageCircle/> {p.replies.length}</button>
     <button aria-label="Share" onClick={async()=>{
       const url=location.origin+root+"?view=post&id="+p.id;
       try{if(navigator.share)await navigator.share({url});else{await navigator.clipboard.writeText(url);warn("Link copied")}}catch{warn("Link was not shared.")}
     }}><Send/></button>
     <button aria-label="Save" aria-pressed={p.saved} style={{marginLeft:"auto"}} onClick={()=>act(p.saved?"unsave":"save",p.id)}><Bookmark fill={p.saved?"currentColor":"none"}/></button>
    </div>
    {p.replies.map((r,i)=><p key={i}><strong>{r.name}</strong> {r.body} {r.removable&&r.id&&<button onClick={()=>act("remove_reply",r.id)}>Remove</button>}</p>)}
    <form onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;if(await act("reply",p.id,String(new FormData(f).get("body")))) f.reset()}}>
     <input id={"reply-"+p.id} name="body" aria-label="Comment text" required maxLength={500} placeholder="Add a comment…"/><button disabled={busy}>Post</button>
    </form>
   </article>
 }
 const feed=items.filter(p=>(!p.story||view==="post")&&(view!=="discover"||[p.name,p.body,p.city].join(" ").toLowerCase().includes(query.toLowerCase())));
 if(view==="home"){
   const affinity=new Set(items.filter(p=>p.liked||p.saved).map(p=>p.author));
   const rank=(p:Entry)=>Date.parse(p.created)/3600000+(p.following?8:0)+(affinity.has(p.author)?4:0)+Math.log1p(p.likes);
   feed.sort((a,b)=>rank(b)-rank(a));
 }
 const pageUrl=(n:number)=>"?view="+encodeURIComponent(view)+"&page="+n+(subject?"&id="+subject:"");
 const badges=data?.badges;
 const shortcuts=<>{badges?.barber&&<a href="/dashboard/barber" aria-label="Professional Dashboard"><Mark kind="barber"/></a>}{badges?.shop&&<a href="/dashboard/owner" aria-label="Business Dashboard"><Mark kind="shop"/></a>}</>;
 return <div className={styles.shell}>
 <header><a className={styles.logo} href={root}>BVRB3R</a>{shortcuts}
  <a aria-label="Notifications" href="?view=notifications"><Heart/>{alerts>0&&<small>{alerts}</small>}</a>
  <a aria-label="Messages" href="?view=inbox"><MessageCircle/>{!!data?.unread&&<small>{data.unread}</small>}</a>
 </header>
 <main aria-busy={busy}>
 {error&&<div role="status">{error} <button onClick={()=>warn("")}>Dismiss</button></div>}
 {!data&&<p role="alert">Community is unavailable. <button onClick={()=>location.reload()}>Retry</button></p>}
 {feedView&&<>
 <div className={styles.stories}>
  <a href="?view=story"><b>{initials} +</b>Your story</a>
  {items.filter(p=>p.story).map(p=><button key={p.id} onClick={()=>show(story===p.id?"":p.id)}><b>{p.name.slice(0,2)}</b>{p.mine?"You":p.name}</button>)}
 </div>
 {items.filter(p=>p.story&&p.id===story).map(card)}
 <div className={styles.row}>{[["For you","home"],["Following","following"],["Nearby","nearby"]].map(([label,key])=><a key={key} aria-current={view===key?"page":undefined} href={"?view="+key}>{label}</a>)}<Link href="/dashboard/client/culture">Culture</Link></div>
 </>}
 {view==="member"&&(!person?<p>Profile unavailable.</p>:<>
   <h1>{person.name}</h1>
   <div className={styles.row}>
    {person.badges.barber&&<Mark kind="barber"/>}{person.badges.shop&&<Mark kind="shop"/>}
    {person.city}
    {!person.mine&&<button onClick={()=>act(person.following?"unfollow":"follow",person.id)}>{person.following?"Unfollow":person.followsYou?"Follow back":"Follow"}</button>}
    {person.chat&&<a href={"?view=chat&id="+person.id}>Message →</a>}
   </div>
   <p>{person.bio}</p>
   {person.barberId&&<a className={styles.line} href={"/booking/new?barberId="+encodeURIComponent(person.barberId)}>Book with {person.name} →</a>}
   {person.shops.map((s,i)=><a key={i} className={styles.line} href={"/dashboard/client/search?type=shops&q="+encodeURIComponent(s.name)}>{s.name} · {s.city} →</a>)}
   {!person.mine&&<button onClick={()=>act("block",person.id)}>Block member</button>}
 </>)}
 {view==="inbox"&&<>
   <h1>Messages</h1>
   <Link className={styles.line} href="/dashboard/client/messages">Bookings, shops and support →</Link>
   <h2>Personal conversations</h2>
   <p>{data?.inbox==="off"?"Personal messages are off.":"You can message people who follow you back."}</p>
   {data?.contacts?.map(c=><a key={c.id} className={styles.line} href={"?view=chat&id="+c.id}>{c.name} {c.unread?c.unread+" new":"→"}</a>)}
   <a className={styles.line} href="?view=followers">View followers →</a>
   <a className={styles.line} href="?view=settings">Message preferences →</a>
 </>}
 {view==="followers"&&<><h1>Followers</h1>{data?.followers?.length?data.followers.map(c=><a className={styles.line} key={c.id} href={"?view=member&id="+c.id}>{c.name} →</a>):<p>No followers yet.</p>}</>}
 {view==="chat"&&<><a href="?view=inbox">← Messages</a>
  {person?.chat?<><h1>{person.name}</h1>
   <div aria-live="polite">{data?.messages?.map(m=><article key={m.id} style={{textAlign:m.mine?"right":"left"}}>
     <small>{m.mine?"You":person.name} · {new Date(m.created).toISOString().slice(0,16).replace("T"," ")} UTC {m.mine&&m.seen?" · Seen":""}</small>
     <p>{m.body}</p>
   </article>)}</div>
   <form onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;if(await act("message",person.id,String(new FormData(f).get("text"))))f.reset()}}>
    <input name="text" required maxLength={1500} aria-label="Message" placeholder="Message…"/><button disabled={busy}>Send</button>
   </form>
   <button onClick={()=>act("block",person.id)}>Block member</button>
  </>:<p>This conversation is unavailable.</p>}
 </>}
 {view==="edit"&&person&&<><h1>Edit bio</h1><form className={styles.stack} onSubmit={async e=>{
    e.preventDefault();if(await act("bio",undefined,String(new FormData(e.currentTarget).get("bio"))))location.assign("?view=profile")
   }}><textarea name="bio" defaultValue={person.bio??""} aria-label="Public bio" maxLength={160}/><button className={styles.cta} disabled={busy}>Save bio</button></form></>}
 {view==="nearby"&&!person?.city&&<p>Add your public city and state in Account details to see nearby posts.</p>}
 {view==="discover"&&<><h1>Discover</h1><div className={styles.row}><a href="/booking/new">Book a cut →</a><a href="/dashboard/client/store">Shop products →</a></div><input type="search" aria-label="Search posts" placeholder="Search recent posts and creators" value={query} onChange={e=>search(e.target.value)}/><Link className={styles.line} href={"/dashboard/client/search?q="+encodeURIComponent(query) as "/dashboard/client/search"}>Find barbers and shops →</Link></>}
 {(view==="create"||view==="story")&&<>
 <h1>Create</h1>
 <form className={styles.stack} onSubmit={async e=>{
  e.preventDefault();const f=new FormData(e.currentTarget);
  const file=f.get("media");if(file instanceof File&&file.size>10485760){warn("Choose a file under 10 MB.");return}
  if(await act(view==="story"?"story":compose,undefined,String(f.get("body")),f))location.assign(root)
 }}>
 {view==="story"?<strong>Story · 24 hours</strong>:<select aria-label="Publish as" onChange={e=>format(e.target.value)}><option value="post">Post</option><option value="story">Story · 24 hours</option></select>}
 <textarea name="body" required maxLength={2200} placeholder="What’s happening in your chair?" aria-label="Caption"/>
 <label>Optional photo or MP4 · up to 10 MB<input type="file" name="media" accept="image/jpeg,image/png,image/webp,video/mp4"/></label>
 <p>Visible to members of the community.</p><button className={styles.cta} disabled={busy||!data}>{busy?"Publishing…":"Publish"}</button></form></>}
 {view==="profile"&&<><h1>{name}</h1><p>{person?.bio}</p><div className={styles.row}><a href="?view=edit">Edit bio</a><a href="?view=followers">Followers</a></div><div className={styles.row}>{shortcuts}<a href="?view=settings">Settings →</a></div>
 <a className={styles.line} href="?view=saved">Saved posts →</a><Link className={styles.line} href="/dashboard/client/profile">Account details →</Link><h2>My posts</h2></>}
 {view==="settings"&&<><h1>Settings</h1><a className={styles.line} href="?view=access">Professional Access →</a><Link className={styles.line} href="/dashboard/account/privacy">Privacy →</Link>
 {data&&<label className={styles.line}>Personal messages<select value={data.inbox??"mutual"} disabled={busy} onChange={e=>act("inbox",undefined,e.target.value)}><option value="mutual">Mutual follows</option><option value="off">Off</option></select></label>}
 {data?.hidden.map(u=><button className={styles.line} key={u.kind+u.id} onClick={()=>act("un"+u.kind,u.id)}>{u.kind==="mute"?"Unmute":"Unblock"} {u.name}</button>)}</>}
 {view==="access"&&<><h1>Professional Access</h1><p>You’re already a client. Apply for either or both professional roles. Your Home stays the same.</p>
 {data&&(["barber","shop"] as const).map(k=>{
 const status=data.requests[k], title=k==="barber"?"Barber":"Shop Owner";
 return <article key={k}><h2>{title}</h2>{badges?.[k]?<a className={styles.line} href={k==="barber"?"/dashboard/barber":"/dashboard/owner"}>Approved · Open dashboard →</a>:<>
 {status&&<p role="status">{status.replaceAll("_"," ")}</p>}
 {(!status||["needs_update","rejected"].includes(status))&&<form className={styles.stack} onSubmit={e=>{e.preventDefault();void act("apply",undefined,k+":"+new FormData(e.currentTarget).get("body"))}}>
 <label>{k==="barber"?"Professional name and city":"Shop name and city"}<input name="body" required minLength={3} maxLength={500}/></label>
 <p>Do not include identity documents or license numbers.</p><button className={styles.cta} disabled={busy}>Apply as {title}</button></form>}</>}</article>
 })}</>}
 {view==="activity"&&<><h1>Activity</h1><a className={styles.line} href="/dashboard/client/store">Orders →</a><Link className={styles.line} href="/dashboard/client/activity">My appointments →</Link><a className={styles.line} href="?view=access">Application status →</a></>}
 {view==="notifications"&&<><h1>Notifications</h1>{alerts>0&&<button onClick={()=>act("clear_alerts")}>Mark all as read</button>}{!data?.events.length&&<p>No new likes or replies.</p>}{data?.events.map((e,i)=><a className={styles.line} key={i} href={"?view=post&id="+e.id}>{e.name} {e.kind==="like"?"liked":"replied to"} “{e.preview}”</a>)}</>}
 {view==="saved"&&<h1>Saved posts</h1>}
 {["home","nearby","following","discover","profile","saved","member","post"].includes(view)&&data&&(feed.length?feed.map(card):<section><h2>{view==="home"?"Find your community":"No matching posts yet"}</h2><a href="?view=discover">Discover people and shops →</a><a href="?view=create">Create a post →</a></section>)}
 {data&&(feedView||["member","profile","chat","saved"].includes(view))&&<div className={styles.row}>
   {page>0&&<a href={pageUrl(page-1)}>← Newer</a>}
   {(view==="chat"?data.messages?.length===50:items.length===30)&&<a href={pageUrl(page+1)}>Older →</a>}
 </div>}
 </main>
 <nav aria-label="Client">{tabs.map(([label,key,Icon])=><a key={key} href={key==="home"?root:"?view="+key} aria-current={view===key?"page":undefined}><Icon size={23}/>{label}</a>)}</nav>
 </div>
}
