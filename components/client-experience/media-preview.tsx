"use client";
import Image from "next/image";
import {useEffect,useRef,useState} from "react";

export function MediaPreview(){
  const input=useRef<HTMLInputElement>(null);
  const [ready,setReady]=useState(false);
  useEffect(()=>{setReady(true)},[]);
  const [url,preview]=useState("");
  const [video,isVideo]=useState(false);
  const [error,warn]=useState("");
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url]);
  function clear(reason=""){
    if(input.current)input.current.value="";
    preview("");warn(reason);
  }
  return <>
    <label>Photo or MP4 · up to 10 MB
      <input disabled={!ready} ref={input} name="media" type="file" accept="image/jpeg,image/png,image/webp,video/mp4"
        onChange={e=>{
          const f=e.target.files?.[0];
          if(!f)return clear();
          if(f.size>10485760)return clear("File exceeds 10 MB. Choose a smaller file.");
          if(!["image/jpeg","image/png","image/webp","video/mp4"].includes(f.type))
            return clear("Choose a JPEG, PNG, WebP or MP4.");
          warn("");isVideo(f.type==="video/mp4");preview(URL.createObjectURL(f));
        }}/>
    </label>
    {error&&<p role="alert">{error}</p>}
    {url&&<div>{video?<video src={url} controls playsInline aria-label="Video preview" onError={()=>clear("Video could not be played.")}/>:
      <Image src={url} width={600} height={600} style={{height:"auto"}} unoptimized alt="Photo preview" onError={()=>clear("Photo could not be opened.")}/>}
      <button type="button" onClick={()=>clear()}>Remove media</button>
    </div>}
  </>;
}
