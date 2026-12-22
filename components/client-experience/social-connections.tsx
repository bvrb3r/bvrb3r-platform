import type {Community,Contact} from "@/lib/community/model";
import {Portrait} from "./portrait";
import styles from "./community.module.css";

export function Suggestions({people,busy,act}:{
  people:Community["suggested"];
  busy:boolean;
  act:(op:string,target:string)=>Promise<boolean>;
}) {
  if(!people?.length) return null;
  return <section aria-label="Suggested creators">
    <h2>People to follow</h2>
    {people.map(person=><div key={person.id} className={styles.row}>
      <a href={"?view=member&id="+person.id} style={{flex:1,minWidth:0,overflowWrap:"anywhere"}}>
        <Portrait src={person.avatar}/>@{person.name}
        <small style={{display:"block"}}>{person.matches?"Posts about your interests":"Recently posted"}</small>
      </a>
      <button disabled={busy} aria-label={"Follow @"+person.name} onClick={()=>act("follow",person.id)}>Follow</button>
      <button disabled={busy} aria-label={"Hide suggestion @"+person.name} onClick={()=>act("hide_person",person.id)}>×</button>
    </div>)}
  </section>;
}

export function Connections({people,view,page}:{people?:Contact[]|null;view:string;page:number}) {
  const incoming=view==="followers";
  const href="?view="+view+"&page=";
  return <>
    <h1>{incoming?"Followers":"Following"}</h1>
    <div className={styles.row}>
      <a href="?view=followers" aria-current={incoming?"page":undefined}>Followers</a>
      <a href="?view=connections" aria-current={!incoming?"page":undefined}>Following</a>
    </div>
    {people?.slice(0,50).map(c=><a key={c.id} className={styles.line} href={"?view=member&id="+c.id}>
      @{c.name || "Member"} →
    </a>)}
    {!people?.length && <p>{page?"No more people.":incoming?"No followers yet.":"You aren’t following anyone yet."}</p>}
    {page>0 && <a href={href+(page-1)}>← Previous people</a>}
    {(people?.length??0)>50 && <a href={href+(page+1)}>More people →</a>}
    <a className={styles.line} href="?view=discover">Discover people →</a>
  </>;
}
