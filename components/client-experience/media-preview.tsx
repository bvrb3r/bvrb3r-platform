"use client";
import type { UploadDraft } from "./upload-draft";
import Image from "next/image";
import { ImagePlus } from "lucide-react";
import styles from "./community.module.css";
import {useEffect,useRef,useState} from "react";

export async function prepareAttachments(form:FormData,story:boolean){
  const files=form.getAll("media").filter((f):f is File=>f instanceof File && f.size>0);
  if(files.length>(story?1:4))throw Error("Choose one attachment per story or up to four photos per post.");
  form.delete("media");
  let size=0;
  for(const file of files){
    let blob:Blob=file;
    if(file.type.startsWith("image/") && file.size>800000){
      const image=await createImageBitmap(file);
      try{
        const scale=Math.min(1,1440/Math.max(image.width,image.height));
        const canvas=document.createElement("canvas");
        canvas.width=Math.max(1,Math.round(image.width*scale));
        canvas.height=Math.max(1,Math.round(image.height*scale));
        const ctx=canvas.getContext("2d");
        if(!ctx)throw Error();
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(),"image/webp",0.82));
      }finally{image.close();}
    }
    size+=blob.size;
    if(size>4000000)throw Error("This upload is over 4 MB after processing. Choose smaller files.");
    form.append("media",blob,file.name);
  }
}

export function MediaPreview({story=false,draft,onEdit}:{story?:boolean;draft?:UploadDraft;onEdit?:()=>void}){
  const input=useRef<HTMLInputElement>(null);
  const [ready,setReady]=useState(false);
  useEffect(()=>{setReady(true)},[]);
  const [urls,preview]=useState<string[]>([]);
  const url=urls[0];
  const active=useRef<string[]>([]);
  useEffect(()=>{active.current.forEach(u=>{if(!urls.includes(u))URL.revokeObjectURL(u)});active.current=urls;},[urls]);
  useEffect(()=>()=>{active.current.forEach(u=>URL.revokeObjectURL(u))},[]);
  const [video,isVideo]=useState(false);
  const [square,crop]=useState(false);
  const [mono,tone]=useState(false);
  const [error,warn]=useState("");

  useEffect(()=>{
    if(!draft||!input.current)return;
    try{
      const transfer=new DataTransfer();
      draft.files.forEach(file=>transfer.items.add(file));
      input.current.files=transfer.files;
      crop(draft.square);tone(draft.mono);
      isVideo(draft.files[0]?.type==="video/mp4");
      preview(draft.files.map(file=>URL.createObjectURL(file)));
    }catch{warn("Choose the original files again to restore this draft.");}
  },[draft]);
  function clear(reason=""){
    onEdit?.();
    if(input.current)input.current.value="";
    preview([]);warn(reason);
  }
  return <>
    <label className={styles.mediaPicker}><ImagePlus size={24} aria-hidden="true" /><span><strong>Add photos or video</strong><small>{story?"One photo":"Up to four photos"} or one MP4 · 4 MB after processing</small></span>
      <input aria-label="Add photos or video" disabled={!ready} multiple={!story} ref={input} name="media" type="file" accept="image/jpeg,image/png,image/webp,video/mp4"
        onChange={e=>{
          crop(false);tone(false);
          const files=Array.from(e.target.files??[]);
          if(!files.length)return clear();
          if(files.length>(story?1:4)||files.some(f=>f.size>10485760||!["image/jpeg","image/png","image/webp","video/mp4"].includes(f.type)))return clear("Choose up to four JPEG, PNG or WebP images under 10 MB each, or one MP4.");
          const movie=files.some(f=>f.type==="video/mp4");
          if(movie && files.length>1)return clear("Choose a single video.");
          warn("");isVideo(movie);preview(files.map(f=>URL.createObjectURL(f)));
        }}/>
    </label>
    {error&&<p role="alert">{error}</p>}
    {url&&<div>{video?<video src={url} controls playsInline aria-label="Video preview" onError={()=>clear("Video could not be played.")}/>:
      <>{urls.map((src,i)=><div key={src}><Image src={src} width={600} height={600} style={{height:"auto",aspectRatio:square?"1":"auto",objectFit:square?"cover":"contain",maxHeight:"none",filter:mono?"grayscale(1)":undefined}} unoptimized alt={"Photo preview "+(i+1)} onError={()=>clear("Photo could not be opened.")}/>
      <label>Describe photo {i+1} for screen readers
        <input name="description" defaultValue={draft?.descriptions[i]??""} maxLength={240} placeholder="What’s happening in this photo?" />
      </label>
      {i>0&&<button type="button" onClick={()=>{
        if(!input.current)return;
        const files=Array.from(input.current.files??[]);
        const transfer=new DataTransfer();
        const order=files.map((_,n)=>n===i?i-1:n===i-1?i:n);
        order.forEach(n=>transfer.items.add(files[n]));
        input.current.files=transfer.files;
        preview(order.map(n=>urls[n]));
        onEdit?.();
      }}>Move photo {i+1} earlier</button>}</div>)}
      <label>Framing<select name="crop" value={square?"square":"original"} onChange={e=>crop(e.target.value==="square")}>
        <option value="original">Original</option><option value="square">Square · centered</option></select></label>
      <label>Color<select name="color" value={mono?"mono":"original"} onChange={e=>tone(e.target.value==="mono")}>
        <option value="original">Original color</option><option value="mono">Black and white</option></select></label></>}
      <button type="button" onClick={()=>clear()}>Remove media</button>
    </div>}
  </>;
}
