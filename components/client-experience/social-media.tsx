"use client";
import { SocialLink } from "./social-link";
import {useEffect,useRef,useState} from "react";
import type {Entry} from "@/lib/community/model";
import {Heart,Bookmark,MessageCircle,X,Volume2,VolumeX,ChevronRight,ChevronLeft} from "lucide-react";
import styles from "./community.module.css";

type Action=(op:string,target?:string,content?:string)=>Promise<boolean>;
function Clip({post,act}:{post:Entry;act:Action}){
  const ref=useRef<HTMLVideoElement>(null);
  const [muted,mute]=useState(true);
  const [ready,setReady]=useState(false);
  const [failed,setFailed]=useState(false);
  const [playing,play]=useState(false);
  const sent=useRef(false);
  const userPaused=useRef(false);
  useEffect(()=>{
    const el=ref.current;
    if(el){setReady(true);setFailed(false);play(!el.paused&&!el.ended);}
    if(!el||typeof IntersectionObserver==="undefined")return;
    let visible=false;
    const update=()=>{
      if(visible&&!userPaused.current&&!document.hidden&&!matchMedia("(prefers-reduced-motion: reduce)").matches)
        void el.play().catch(()=>play(!el.paused&&!el.ended));
      else el.pause();
    };
    const observer=new IntersectionObserver(([entry])=>{visible=entry.intersectionRatio>.7;update()},{threshold:[0,.7,1]});
    observer.observe(el);
    document.addEventListener("visibilitychange",update);
    return ()=>{observer.disconnect();el.pause();document.removeEventListener("visibilitychange",update)};
  },[post.media]);
  return <section className={styles.clip}>
    <video onError={()=>{play(false);setFailed(true)}} onEmptied={()=>play(false)} playsInline muted={muted} ref={ref} preload="metadata" src={post.media??undefined}
      onPlaying={e=>play(!e.currentTarget.paused)} onPause={e=>play(!e.currentTarget.paused&&!e.currentTarget.ended)} onEnded={async e=>{
        const el=e.currentTarget;
        play(false);
        if(!sent.current){sent.current=true;void act("complete",post.id)}
        el.currentTime=0;
        if(!userPaused.current&&!document.hidden&&!matchMedia("(prefers-reduced-motion: reduce)").matches)await el.play().catch(()=>undefined);
      }}/>
    <button disabled={!ready||failed} className={styles.play} aria-label={playing?"Pause clip":"Play clip"} onClick={()=>{
      const el=ref.current;if(!el)return;userPaused.current=!el.paused;
      if(el.paused)void el.play().catch(()=>play(false));else {el.pause();play(false)}
    }}>{failed?"Video unavailable":playing?"":"▶"}</button>
    <div className={styles.tools}>
      <button disabled={!ready||failed} aria-label={muted?"Enable sound":"Mute"} onClick={()=>mute(!muted)}>{muted?<VolumeX/>:<Volume2/>}</button>
      <button aria-label="Like clip" aria-pressed={post.liked} onClick={()=>act(post.liked?"unlike":"like",post.id)}><Heart fill={post.liked?"red":"none"}/>{post.likes}</button>
      <SocialLink aria-label="Clip comments" href={`?view=post&id=${post.id}`}><MessageCircle/>{post.replies.length}</SocialLink>
      <button aria-label="Save clip" aria-pressed={post.saved} onClick={()=>act(post.saved?"unsave":"save",post.id)}><Bookmark fill={post.saved?"white":"none"}/></button>
      <button aria-label="Hide clip" onClick={()=>act("dismiss",post.id)}><X/></button>
    </div>
    <div className={styles.caption}><SocialLink href={post.mine?"?view=profile":`?view=member&id=${encodeURIComponent(post.author)}`}>{post.name}</SocialLink><p>{post.body}</p></div>
  </section>
}

export function Clips({posts,act}:{posts:Entry[];act:Action}){
  const videos=posts.filter(p=>p.video&&p.media&&!p.story);
  return videos.length?<div className={styles.reel} aria-label="Clips" tabIndex={0}>
    {videos.map(p=><Clip key={p.id} post={p} act={act}/>)}
  </div>:<section><h2>No clips yet</h2><SocialLink href="?view=create">Share a video →</SocialLink></section>;
}

export function StoryViewer({items,id,show}:{items:Entry[];id:string;show:(id:string)=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const index=items.findIndex(p=>p.id===id);
  const post=items[index];
  const [paused,pause]=useState(false);
  useEffect(()=>{
    const el=ref.current;
    if(!el||!post)return;
    if(!el.open)el.showModal();
    if(post.video||paused||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const timer=setTimeout(()=>show(items[index+1]?.id??""),7000);
    return ()=>clearTimeout(timer);
  },[post,items,index,paused,show]);
  if(!post)return null;
  return <dialog ref={ref} aria-label="Story viewer" className={styles.viewer} onCancel={()=>show("")}>
    <div className={styles.row}><strong>{post.name}</strong><small>{index+1} / {items.length}</small>
      <button aria-label="Close story" onClick={()=>show("")}><X/></button></div>
    {post.video?<video key={id} controls playsInline muted autoPlay src={post.media??undefined} onEnded={()=>show(items[index+1]?.id??"")}/>:
      post.media?<div role="img" aria-label={post.body} className={styles.photo} style={{backgroundImage:"url("+JSON.stringify(post.media)+")"}}/>:null}
    <p>{post.body}</p>
    <div className={styles.row}>
      <button aria-label="Previous story" disabled={index===0} onClick={()=>show(items[index-1].id)}><ChevronLeft/></button>
      {!post.video&&<button onClick={()=>pause(!paused)}>{paused?"Resume":"Pause"}</button>}
      <SocialLink href={`?view=post&id=${post.id}`}>Replies</SocialLink>
      <button aria-label="Next story" onClick={()=>show(items[index+1]?.id??"")}><ChevronRight/></button>
    </div>
  </dialog>
}
