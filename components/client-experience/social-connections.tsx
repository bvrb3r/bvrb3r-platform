import { SocialAction } from "./social-action";
import { SocialLink } from "./social-link";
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
    {people.map(person=><div key={person.id} className={styles.suggestion}>
      <SocialLink href={`?view=member&id=${person.id}`}>
        <Portrait src={person.avatar} name={person.name}/><span>@{person.name}
        <small>{person.matches?"Posts about your interests":"Recently posted"}</small></span>
      </SocialLink>
      <SocialAction disabled={busy} aria-label={"Follow @"+person.name} action={()=>act("follow",person.id)} pendingLabel="Following…">Follow</SocialAction>
      <SocialAction disabled={busy} aria-label={"Hide suggestion @"+person.name} action={()=>act("hide_person",person.id)} pendingLabel="…">×</SocialAction>
    </div>)}
  </section>;
}

export function Connections({people,view,page}:{people?:Contact[]|null;view:string;page:number}) {
  const incoming=view==="followers";
  const href = (pageNo: number): `?${string}` => `?view=${encodeURIComponent(view)}&page=${pageNo}`;
  return <>
    <h1>{incoming?"Followers":"Following"}</h1>
    <div className={styles.row}>
      <SocialLink href="?view=followers" aria-current={incoming?"page":undefined}>Followers</SocialLink>
      <SocialLink href="?view=connections" aria-current={!incoming?"page":undefined}>Following</SocialLink>
    </div>
    {people?.slice(0,50).map(c=><SocialLink key={c.id} className={styles.line} href={`?view=member&id=${c.id}`}>
      @{c.name || "Member"} →
    </SocialLink>)}
    {!people?.length && <p>{page?"No more people.":incoming?"No followers yet.":"You aren’t following anyone yet."}</p>}
    {page>0 && <SocialLink href={href(page-1)}>← Previous people</SocialLink>}
    {(people?.length??0)>50 && <SocialLink href={href(page+1)}>More people →</SocialLink>}
    <SocialLink className={styles.line} href="?view=discover">Discover people →</SocialLink>
  </>;
}
