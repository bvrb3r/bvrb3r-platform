"use client";
import { FeedEmpty } from "./feed-empty";
import {CreatorInsights} from "./creator-insights";
import {subscribeToSignals} from "./social-signals";
import {LiveRehearsal} from "./live-rehearsal";
import {MediaPreview} from "./media-preview";
import {Clips,StoryViewer} from "./social-media";
import Image from "next/image";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {Clapperboard,Bookmark,Heart,Home,MessageCircle,Plus,Search,Send,Store,UserRound} from "lucide-react";
import type {Community,Entry} from "@/lib/community/model";
import styles from "./community.module.css";

const root="/dashboard/client";
const tabs=[["Home","home",Home],["Discover","discover",Search],["Create","create",Plus],["Clips","clips",Clapperboard],["Profile","profile",UserRound]] as const;
function Pole(){
 return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="8" y="5" width="8" height="14" rx="1"/><path d="M7 3h10M7 21h10M8 12l8-6M8 18l8-6"/></svg>
}
function Mark({kind}:{kind:"barber"|"shop"}){
 return <span className={kind==="barber"?styles.blue:styles.gold} title={kind==="barber"?"Approved barber":"Approved shop owner"}>{kind==="barber"?<Pole/>:<Store size={21}/>}</span>
}
export function ClientCommunity({name,initial,view,subject=null,page=0,term=""}:{term?:string;subject?:string|null;page?:number;name:string;initial:Community|null;view:string}){
 const [data,set]=useState(initial),[busy,lock]=useState(false),[error,warn]=useState("");
 const [query,search]=useState(term),[story,show]=useState("");
 const [editor,edit]=useState("");
 const [caption,write]=useState(view==="create"&&term?"#"+term+" ":initial?.draft??"");
 const [compose,format]=useState("post");
 useEffect(()=>{set(initial);warn("");show("")},[initial,view]);
 const revision=useRef(0);
 const sending=useRef(false);
 const [denied,deny]=useState(false);
 function clearPrivateView(){
   ++revision.current;
   deny(true);
   set(null);
   append([]);
   show("");
   write("");
   edit("");
   warn("");
 }
 const person=data?.person;
 const [extra,append]=useState<Entry[][]>([]);
 const [loading,pending]=useState(false);
 const [failed,retry]=useState(false);
 const sentinel=useRef<HTMLButtonElement>(null);
 const tail=extra.at(-1)??data?.posts??[];
 const items=Array.from(new Map([...(data?.posts??[]),...extra.flat()].map(p=>[p.id,p])).values());
 const feedView=["trending","home","nearby","following"].includes(view);
 const more=!!data&&feedView&&tail.length===30&&page+extra.length<10000;
 useEffect(()=>{append([]);retry(false);pending(false)},[initial,view,term,page,subject]);
 useEffect(()=>{
   if(!more||busy)return;
   if(!loading){
     if(failed||!sentinel.current||typeof IntersectionObserver==="undefined")return;
     const observer=new IntersectionObserver(entries=>{
       if(entries.some(e=>e.isIntersecting))pending(true);
     },{rootMargin:"300px"});
     observer.observe(sentinel.current);
     return ()=>observer.disconnect();
   }
   const controller=new AbortController();
   const body=new FormData();
   body.set("op","read");body.set("view",view);body.set("q",term);
   body.set("page",String(page+extra.length+1));
   void fetch("/api/community",{method:"POST",body,signal:controller.signal}).then(async r=>{
     if(controller.signal.aborted)return;
     if(!controller.signal.aborted&&(r.status===401||r.status===403)){clearPrivateView();return}
     if(!r.ok)throw Error();
     const next:Community=await r.json();
     if(!Array.isArray(next.posts))throw Error();
     if(!controller.signal.aborted){append(prev=>[...prev,next.posts]);retry(false)}
   }).catch(()=>{if(!controller.signal.aborted)retry(true)})
   .finally(()=>{if(!controller.signal.aborted)pending(false)});
   return ()=>controller.abort();
 },[view,more,term,page,extra.length,loading,busy,failed]);
 const alerts=data?.events.filter(e=>!data.readThrough||Date.parse(e.created)>Date.parse(data.readThrough)).length??0;
 useEffect(()=>{
   if(denied||!initial||busy||!["clips","chat","inbox","notifications","home","nearby","following","member","profile","post","saved"].includes(view))return;
   const controller=new AbortController();
   const refresh=async()=>{
     if(document.hidden)return;
     const current=++revision.current;
     const f=new FormData();
     f.set("op",view==="chat"&&subject?"seen":"read");
     f.set("q",term);f.set("view",view);f.set("page",String(page));
     if(subject){f.set("id",subject);f.set("target",subject)}
     try{
       const r=await fetch("/api/community",{method:"POST",body:f,signal:controller.signal});
       if(!controller.signal.aborted&&(r.status===401||r.status===403)){clearPrivateView();return}
       if(!r.ok)throw Error();
       const updated=await r.json();
       if(current===revision.current&&!controller.signal.aborted)set(updated);
     }catch{if(!controller.signal.aborted)warn("Refresh failed. Check your connection.")}
   };
   if(view==="chat")void refresh();
   const unsubscribe=subscribeToSignals(refresh);
   const timer=setInterval(refresh,view==="chat"?12000:180000);
   document.addEventListener("visibilitychange",refresh);
   return ()=>{unsubscribe();controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",refresh)};
 },[denied,initial,busy,page,view,subject,term]);
 const initials=name.split(" ").map(n=>n[0]).join("").slice(0,2);
 async function act(op:string,target?:string,content="",form=new FormData()){
   if(denied||!data||sending.current)return false;
   sending.current=true;
   ++revision.current;lock(true);warn("");
   const index=target&&!data?.posts.some(p=>p.id===target)?extra.findIndex(batch=>batch.some(p=>p.id===target||p.replies.some(r=>r.id===target))):-1;
   form.set("q",term);form.set("view",view);form.set("page",String(page+index+1));if(subject)form.set("id",subject);
   form.set("op",op); if(target)form.set("target",target);form.set("content",content);
   try{
     const r=await fetch("/api/community",{method:"POST",body:form});
     if(r.status===401||r.status===403){clearPrivateView();return false}
     if(!r.ok)throw Error();
     const result:Community=await r.json();
     if(["block","mute","unfollow","follow","reset_feed","report"].includes(op)){
       append([]);
       if(index>=0){location.reload();return true}
     }
     if(index<0)set(result);
     else append(prev=>prev.map((batch,i)=>i===index?result.posts:batch));
     return true;
   }catch{warn("Could not save. Check your connection and try again.");return false}
   finally{sending.current=false;lock(false)}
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
       {!p.story&&p.mine&&<button onClick={()=>edit("edit"+p.id)}>Edit post</button>}
       {!p.mine&&<button onClick={()=>act("dismiss",p.id)}>Not interested</button>}
     </details>
    </div>
    {p.media&&(p.video?<video controls playsInline src={p.media}/>:<Image unoptimized width={960} height={960} style={{height:"auto"}} src={p.media} alt={p.body.slice(0,140)}/>)}
    <p>{p.body.split(/(#[a-zA-Z0-9_]{2,32}\b)/g).map((part,i)=>i%2?<a key={i} className={styles.tag} href={topicLink(part.slice(1))}>{part}</a>:part)}{p.edited&&<small> · Edited</small>}</p>
    {p.quote&&<a className={styles.quote} href={"?view=post&id="+p.quote.id}><strong>{p.quote.name}</strong><p>{p.quote.body}</p></a>}
    {(editor==="edit"+p.id||editor==="quote"+p.id)&&<form className={styles.stack} onSubmit={async e=>{
       e.preventDefault();const op=editor.startsWith("edit")?"edit":"quote";
       if(await act(op,p.id,String(new FormData(e.currentTarget).get("body")))){edit("");if(op==="quote")warn("Shared to your profile.")}
    }}><textarea name="body" aria-label="Post text" required={editor.startsWith("edit")} maxLength={2200} defaultValue={editor.startsWith("edit")?p.body:""} placeholder="Add your take or repost as is"/>
    <button disabled={busy} className={styles.cta}>{editor.startsWith("edit")?"Save changes":"Repost"}</button><button type="button" onClick={()=>edit("")}>Cancel</button></form>}
    <div className={styles.row}>
     <button aria-label="Like" aria-pressed={p.liked} onClick={()=>act(p.liked?"unlike":"like",p.id)}><Heart fill={p.liked?"#db163c":"none"}/> {p.likes}</button>
     <button aria-label="Comment" onClick={()=>document.getElementById("reply-"+p.id)?.focus()}><MessageCircle/> {p.replies.length}</button>
     <button aria-label="Share" onClick={async()=>{
       const url=location.origin+root+"?view=post&id="+p.id;
       try{if(navigator.share)await navigator.share({url});else{await navigator.clipboard.writeText(url);warn("Link copied")}}catch{warn("Link was not shared.")}
     }}><Send/></button>
     {!p.story&&!p.quote&&<button onClick={()=>edit("quote"+p.id)}>Quote</button>}
     <button aria-label="Save" aria-pressed={p.saved} style={{marginLeft:"auto"}} onClick={()=>act(p.saved?"unsave":"save",p.id)}><Bookmark fill={p.saved?"currentColor":"none"}/></button>
    </div>
    {p.replies.map((r,i)=><p key={i}><strong>{r.name}</strong> {r.body} {r.removable&&r.id&&<button onClick={()=>act("remove_reply",r.id)}>Remove</button>}</p>)}
    <form onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;if(await act("reply",p.id,String(new FormData(f).get("body")))) f.reset()}}>
     <input id={"reply-"+p.id} name="body" aria-label="Comment text" required maxLength={500} placeholder="Add a comment…"/><button disabled={busy}>Post</button>
    </form>
   </article>
 }
 const feed=items.filter(p=>!p.story||view==="post");
 const topics=data?.topics??[];
 const suggestions=Array.from(new Set([...topics,...(data?.popular??[]).map(t=>t.tag),"barberculture","tampa","music","sports","beauty","fashion","gaming","comedy","business"]));
 const topicLink=(tag:string)=>"?view=topic&q="+encodeURIComponent(tag.toLowerCase());
 const pageUrl=(n:number)=>"?view="+encodeURIComponent(view)+"&page="+n+(subject?"&id="+subject:"")+(term?"&q="+encodeURIComponent(term):"");
 const badges=data?.badges;
 const shortcuts=<>{badges?.barber&&<a href="/dashboard/barber" aria-label="Professional Dashboard"><Mark kind="barber"/></a>}{badges?.shop&&<a href="/dashboard/owner" aria-label="Business Dashboard"><Mark kind="shop"/></a>}</>;
 return <div className={styles.shell}>
 <a className={styles.skip} href="#social-content">Skip to content</a>
 <header><a className={styles.logo} href={root}>BVRB3R</a>{shortcuts}
  <a aria-label="Notifications" href="?view=notifications"><Heart/>{alerts>0&&<small>{alerts}</small>}</a>
  <a aria-label="Messages" href="?view=inbox"><MessageCircle/>{!!data?.unread&&<small>{data.unread}</small>}</a>
 </header>
 <main id="social-content" tabIndex={-1} aria-busy={busy||loading}>
 {!data?<section role="alert">
   <h2>{denied?"Access interrupted":"Community is unavailable"}</h2>
   {denied?<a href="/login">Log in again →</a>:<button onClick={()=>location.reload()}>Retry</button>}
 </section>:<>
 {error&&<div role="status">{error} <button onClick={()=>warn("")}>Dismiss</button></div>}

 {feedView&&<>
 <div className={styles.stories}>
  <a href="?view=story"><b>{initials} +</b>Your story</a>
  {items.filter(p=>p.story).map(p=><button key={p.id} onClick={()=>show(story===p.id?"":p.id)}><b>{p.name.slice(0,2)}</b>{p.mine?"You":p.name}</button>)}
 </div>
 {story&&<StoryViewer items={items.filter(p=>p.story)} id={story} show={show}/>}
 <div className={styles.row}>{[["For you","home"],["Following","following"],["Nearby","nearby"],["Trending","trending"]].map(([label,key])=><a key={key} aria-current={view===key?"page":undefined} href={"?view="+key}>{label}</a>)}<Link href="/dashboard/client/culture">Culture</Link></div>
 </>}
 {view==="clips"&&data&&<Clips posts={feed} act={act}/>}
 {view==="groups"&&<><h1>Communities</h1><p>Follow public topics to shape your feed. Tap a topic to join the conversation.</p>
 {suggestions.map(tag=><div key={tag} className={styles.row}><a href={topicLink(tag)}>#{tag}</a>
 <button className={styles.topic} aria-pressed={topics.includes(tag)} onClick={()=>act(topics.includes(tag)?"leave":"join",undefined,tag)}>{topics.includes(tag)?"Joined":"Join"}</button></div>)}</>}
 {view==="topic"&&<><h1>#{term}</h1><div className={styles.row}>
 <button className={styles.topic} aria-pressed={topics.includes(term)} onClick={()=>act(topics.includes(term)?"leave":"join",undefined,term)}>{topics.includes(term)?"Joined":"Join"}</button>
 <a href={"?view=create&q="+encodeURIComponent(term)}>Post here →</a></div></>}
 {view==="studio"&&<><h1>Creator Studio</h1><CreatorInsights insights={data?.insights}/><LiveRehearsal/><h2>All time</h2><p>Totals for your published posts, excluding your own interactions.</p>
 <div className={styles.stats}>{Object.entries(data?.studio??{}).map(([label,count])=><div key={label}><strong>{count}</strong>{label}</div>)}</div>
 <a className={styles.line} href="?view=create">Create or resume draft →</a></>}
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
 {view==="discover"&&<><h1>Discover</h1>
 <form method="get"><input type="hidden" name="view" value="discover"/><input name="q" maxLength={80} type="search" aria-label="Search posts and people" placeholder="Search posts and people" value={query} onChange={e=>search(e.target.value)}/><button>Search</button></form>
 <div className={styles.row}><a href="?view=groups">Communities</a><a href="/booking/new">Book a cut</a><a href="/dashboard/client/store">Shop products</a></div>
 <a className={styles.line} href={"/dashboard/client/search?q="+encodeURIComponent(query)}>Find barbers and shops →</a>
 {data?.people?.map(c=><a className={styles.line} key={c.id} href={"?view=member&id="+c.id}>@{c.name} →</a>)}
 <div className={styles.row}>{suggestions.slice(0,6).map(tag=><a className={styles.topic} key={tag} href={topicLink(tag)}>#{tag}</a>)}</div></>}
 {(view==="create"||view==="story")&&<>
 <h1>Create</h1>
 <form className={styles.stack} onSubmit={async e=>{
  e.preventDefault();const f=new FormData(e.currentTarget);
  const file=f.get("media");if(file instanceof File&&file.size>10485760){warn("Choose a file under 10 MB.");return}
  if(await act(view==="story"?"story":compose,undefined,String(f.get("body")),f))location.assign(root)
 }}>
 {view==="story"?<strong>Story · 24 hours</strong>:<select aria-label="Publish as" onChange={e=>format(e.target.value)}><option value="post">Post</option><option value="story">Story · 24 hours</option></select>}
 <textarea name="body" required value={caption} onChange={e=>write(e.target.value)} maxLength={2200} placeholder="What’s happening?" aria-label="Caption"/>
 {view==="create"&&compose==="post"&&<button type="button" disabled={busy||!data} onClick={async()=>{if(await act("draft",undefined,caption))warn("Text draft saved. Add media when publishing.")}}>Save text draft</button>}
 <MediaPreview/>
 <p>Visible to members of the community.</p><button className={styles.cta} disabled={busy||!data}>{busy?"Publishing…":"Publish"}</button></form></>}
 {view==="profile"&&<><h1>{name}</h1><small>User Account</small><p>{person?.bio}</p><div className={styles.row}><a href="?view=edit">Edit bio</a><a href="?view=followers">Followers</a></div><div className={styles.row}>{shortcuts}<a href="?view=settings">Settings →</a></div>
 <a className={styles.line} href="?view=studio">Creator Studio →</a><a className={styles.line} href="?view=groups">Communities →</a>
 <a className={styles.line} href="?view=activity">Activity →</a><a className={styles.line} href="?view=saved">Saved posts →</a><Link className={styles.line} href="/dashboard/client/profile">Account details →</Link><h2>My posts</h2></>}
 {view==="settings"&&<><h1>Settings</h1><a className={styles.line} href="?view=access">Professional Access →</a><Link className={styles.line} href="/dashboard/account/privacy">Privacy →</Link>
 <button className={styles.line} onClick={()=>confirm("Remove your followed topics and video preferences and restore hidden recommendations?")&&act("reset_feed")}>Reset topics and video preferences</button>
 {data&&<label className={styles.line}>Personal messages<select value={data.inbox??"mutual"} disabled={busy} onChange={e=>act("inbox",undefined,e.target.value)}><option value="mutual">Mutual follows</option><option value="off">Off</option></select></label>}
 {data?.hidden.map(u=><button className={styles.line} key={u.kind+u.id} onClick={()=>act("un"+u.kind,u.id)}>{u.kind==="mute"?"Unmute":"Unblock"} {u.name}</button>)}</>}
 {view==="access"&&<><h1>Professional Access</h1><p>Your User Account includes social features. Apply for barber or shop access here, or keep using Home without applying.</p>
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
 {["home","nearby","following","trending","topic","discover","profile","saved","member","post"].includes(view)&&data&&(feed.length?feed.map(card):<FeedEmpty view={view} term={term}/>)}
 {data&&(feedView||["topic","discover","clips","member","profile","chat","saved"].includes(view))&&<div className={styles.row}>
   {page>0&&<a href={pageUrl(page-1)}>← Newer</a>}
   {failed&&<span role="alert">Could not load more posts.</span>}
   {more&&<button ref={sentinel} disabled={busy||loading} onClick={()=>pending(true)}>{loading?"Loading posts…":failed?"Retry loading posts":"Load more posts"}</button>}
   {!feedView&&(view==="chat"?data.messages?.length===50:items.length===30)&&<a href={pageUrl(page+1)}>Older →</a>}
 </div>}
 </>}
 </main>
 <nav aria-label="Social navigation">{tabs.map(([label,key,Icon])=><a key={key} href={key==="home"?root:"?view="+key} aria-current={(view===key||(feedView&&key==="home"))?"page":undefined}><Icon size={23}/>{label}</a>)}</nav>
 </div>
}
