"use client";
import { SocialLink } from "./social-link";
import {useState} from "react";
import type {Community} from "@/lib/community/model";
import styles from "./community.module.css";

export function CreatorInsights({insights}:{insights:Community["insights"]}){
  const [days,choose]=useState<7|30>(7);
  const report=insights?.[days];
  if(!report)return <p role="status">Period comparisons unavailable. <SocialLink href="?view=studio">Retry</SocialLink></p>;
  return <section>
    <h2>Post performance</h2>
    <div className={styles.row}>{([7,30] as const).map(n=>
      <button key={n} className={styles.topic} aria-pressed={days===n} onClick={()=>choose(n)}>{n} days</button>
    )}</div>
    <p>Lifetime totals for posts published in the last {days} days compared with posts from the preceding {days} days. Your own interactions are excluded.</p>
    <div aria-live="polite" className={styles.stats}>
      {Object.entries(report.current).map(([label,value])=>{
        const delta=value-report.previous[label];
        return <div key={label}><strong>{value.toLocaleString("en-US")}</strong>{label}<br/><small>{delta>0?"+":""}{delta} vs previous</small></div>
      })}
    </div>
    <h3>Top posts by likes, saves and comments</h3>
    {report.top.length?report.top.map(post=>
      <SocialLink className={styles.line} key={post.id} href={`?view=post&id=${post.id}`}>{post.caption} · {post.interactions} interactions</SocialLink>
    ):<SocialLink href="?view=create">Share your first post for this period →</SocialLink>}
  </section>;
}
