"use client";
import Image from "next/image";
import {useEffect,useRef,useState} from "react";

export function MediaPreview(){
  const input=useRef<HTMLInputElement>(null);
  const [ready,setReady]=useState(false);
  useEffect(()=>{setReady(true)},[]);
  const [url,preview]=useState("");
  const [video,isVideo]=useState(false);
  const [square,crop]=useState(false);
  const [mono,tone]=useState(false);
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
          crop(false);tone(false);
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
      <><Image src={url} width={600} height={600} style={{height:"auto",aspectRatio:square?"1":"auto",objectFit:square?"cover":"contain",maxHeight:"none",filter:mono?"grayscale(1)":undefined}} unoptimized alt="Photo preview" onError={()=>clear("Photo could not be opened.")}/>
      <label>Framing<select name="crop" value={square?"square":"original"} onChange={e=>crop(e.target.value==="square")}>
        <option value="original">Original</option><option value="square">Square · centered</option></select></label>
      <label>Color<select name="color" value={mono?"mono":"original"} onChange={e=>tone(e.target.value==="mono")}>
        <option value="original">Original color</option><option value="mono">Black and white</option></select></label></>}
      <button type="button" onClick={()=>clear()}>Remove media</button>
    </div>}
  </>;
}
