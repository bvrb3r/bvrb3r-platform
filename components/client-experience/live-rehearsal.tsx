"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import styles from "./community.module.css";

export function LiveRehearsal(){
  const camera=useRef<HTMLVideoElement>(null);
  const stream=useRef<MediaStream|null>(null);
  const generation=useRef(0);
  const [state,setState]=useState<"off"|"starting"|"ready"|"error">("off");
  const [muted,mute]=useState(true);
  function stop(){
    generation.current++;
    stream.current?.getTracks().forEach(track=>track.stop());
    stream.current=null;
    if(camera.current)camera.current.srcObject=null;
  }
  const close=useCallback(()=>{stop();setState("off");mute(true)},[])
  useEffect(()=>{
    const hide=()=>{if(document.hidden)close()};
    window.addEventListener("pagehide",close);
    document.addEventListener("visibilitychange",hide);
    return ()=>{stop();window.removeEventListener("pagehide",close);document.removeEventListener("visibilitychange",hide)};
  },[close]);
  async function start(){
    const token=++generation.current;
    setState("starting");
    try{
      const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user"},audio:true});
      if(token!==generation.current||!camera.current){media.getTracks().forEach(t=>t.stop());return}
      stream.current=media;
      media.getAudioTracks().forEach(t=>{t.enabled=false});
      media.getTracks().forEach(t=>t.addEventListener("ended",()=>{if(token===generation.current)close()}));
      camera.current.srcObject=media;
      await camera.current.play();
      if(token===generation.current)setState("ready");
    } catch {
      if(token===generation.current){stop();setState("error")}
    }
  }
  return <section>
    <h2>Private camera rehearsal</h2>
    <p>This preview stays on your device. Nothing is recorded or broadcast.</p>
    <video ref={camera} playsInline muted hidden={state!=="ready"} aria-label="Camera preview"/>
    {state==="error"&&<p role="alert">Camera or microphone unavailable. Check permissions before retrying.</p>}
    <div className={styles.row}>
      {state==="ready"&&<button onClick={()=>{
        stream.current?.getAudioTracks().forEach(t=>{t.enabled=muted});mute(!muted);
      }}>{muted?"Enable microphone":"Mute microphone"}</button>}
      {state==="off"||state==="error"?<button onClick={start}>Preview camera</button>:<button onClick={close}>Stop preview</button>}
    </div>
  </section>
}
