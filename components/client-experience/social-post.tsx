"use client";

import { Report } from "./social-safety";
import { useEffect, useRef, useState } from "react";
import { DashboardPhoto as Image } from "./dashboard-photo";
import { Bookmark, Heart, MessageCircle, Send } from "lucide-react";
import { Portrait } from "./portrait";
import { SocialAction } from "./social-action";
import { SocialLink } from "./social-link";
import type { Entry, Contact } from "@/lib/community/model";
import { ProfessionalMark } from "./professional-mark";
import styles from "./community.module.css";

type SocialPostProps = {
  formsReady?: boolean;
  priorityPhoto?: boolean;
  post: Entry;
  contacts?: Contact[];
  collections?: string[] | null;
  name: string;
  busy: boolean;
  editor: string;
  edit: (id: string) => void;
  warn: (message: string) => void;
  act: (operation: string, target?: string, content?: string) => Promise<boolean>;
  topicLink: (tag: string) => `?${string}`;
  root: string;
};

export function SocialPost({
  formsReady = true,
  priorityPhoto = false,
  post: p,
  contacts,
  collections,
  name,
  busy,
  editor,
  edit,
  warn,
  act,
  topicLink,
  root,
}: SocialPostProps) {
  const [slide, setSlide] = useState(0);
  const photos = p.media ? [p.media, ...(p.photos ?? [])] : [];
  const current = slide < photos.length ? slide : 0;
  const [commentPending, setCommentPending] = useState(false);
  const [quotePending, setQuotePending] = useState(false);
  const commentLock = useRef(false);
  const quoteLock = useRef(false);
  const quoteInput = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (editor === "edit" + p.id || editor === "quote" + p.id) quoteInput.current?.focus();
  }, [editor, p.id]);
  const [parent, setParent] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [sent, setSent] = useState("");
  const replying = p.replies.find(r=>r.id===parent);
  const profile: `?${string}` = p.mine ? "?view=profile" : `?view=member&id=${encodeURIComponent(p.author)}`;
  const author = p.mine ? name : p.name;
  if (p.archived) return (
    <article>
      <small>Only you can see this archived post</small>
      <p>{p.body || (p.video ? "Video" : "Photo")}</p>
      <button disabled={busy} onClick={()=>act("restore",p.id)}>Restore post</button>
    </article>
  );
  return (
    <article id={"post-" + p.id} aria-label={"Post by " + author}>
      <div className={styles.row}>
        <SocialLink href={profile}>
          <Portrait src={p.avatar} name={author} />
          <strong>{p.mine ? name : p.name}</strong>
        </SocialLink>
        {p.badges.barber && (
          <SocialLink aria-label="Barber profile" href={profile}>
            <ProfessionalMark kind="barber" />
          </SocialLink>
        )}
        {p.badges.shop && (
          <SocialLink aria-label="Shop profile" href={profile}>
            <ProfessionalMark kind="shop" />
          </SocialLink>
        )}
        {!p.mine && (
          <SocialAction aria-pressed={p.following} aria-label={(p.following ? "Following " : "Follow ") + author} disabled={busy} action={() => act(p.following ? "unfollow" : "follow", p.author)} pendingLabel={p.following ? "Unfollowing…" : "Following…"}>
            {p.following ? "Following" : "Follow"}
          </SocialAction>
        )}
        <details>
          <summary aria-label={"Post options for " + author}>•••</summary>
          {p.mine ? (
            <button onClick={() => confirm("Delete this post?") && act("delete", p.id)}>Delete</button>
          ) : (
            <>
              <Report kind="post" id={p.id} act={act}/>
              <button onClick={() => act("mute", p.author)}>Mute</button>
              <button onClick={() => act("block", p.author)}>Block</button>
            </>
          )}
          {!p.story && p.mine && <button disabled={busy} onClick={()=>act("archive",p.id)}>Archive</button>}
          {!p.story && p.mine && <button disabled={busy||quotePending} onClick={() => { if (!quoteLock.current) edit("edit" + p.id); }}>Edit post</button>}
          {!p.mine && <button onClick={() => act("dismiss", p.id)}>Not interested</button>}
        </details>
      </div>
      {p.media &&
        (p.video ? (
          <video controls playsInline preload="none" aria-label={p.descriptions?.[0] || p.body || "Video by " + author} src={p.media} />
        ) : (
          <Image
            unoptimized
            loading={priorityPhoto && current === 0 ? "eager" : "lazy"}
              fetchPriority={priorityPhoto && current === 0 ? "high" : "auto"}
            decoding="async"
            width={960}
            height={960}
            style={{ height: "auto" }}
            src={photos[current] ?? p.media}
            alt={p.descriptions?.[current] || p.body.slice(0, 140) || "Photo " + (current + 1)}
          />
        ))}
      {photos.length > 1 && <div className="flex items-center justify-between">
        <button disabled={!current} onClick={()=>setSlide(current-1)}>Previous photo</button>
        <span aria-live="polite">{current+1} of {photos.length}</span>
        <button disabled={current===photos.length-1} onClick={()=>setSlide(current+1)}>Next photo</button>
      </div>}
      <p>
        {p.body.split(/(#[a-zA-Z0-9_]{2,32}\b)/g).map((part, i) =>
          i % 2 ? (
            <SocialLink key={i} className={styles.tag} href={topicLink(part.slice(1))}>
              {part}
            </SocialLink>
          ) : (
            part
          ),
        )}
        {p.edited && <small> · Edited</small>}
      </p>
      {p.quote && (
        <SocialLink className={styles.quote} href={`?view=post&id=${encodeURIComponent(p.quote.id)}`}>
          <strong>{p.quote.name}</strong>
          <p>{p.quote.body}</p>
        </SocialLink>
      )}
      {(editor === "edit" + p.id || editor === "quote" + p.id) && (
        <form
          className={styles.stack}
          onSubmit={async (e) => {
            e.preventDefault();
            if (quoteLock.current) return;
            quoteLock.current = true;
            setQuotePending(true);
            const op = editor.startsWith("edit") ? "edit" : "quote";
            try {
              if (await act(op, p.id, String(new FormData(e.currentTarget).get("body")))) {
                edit("");
                if (op === "quote") warn("Shared to your profile.");
              }
            } finally { quoteLock.current = false; setQuotePending(false); }
          }}
        >
          <textarea
            ref={quoteInput}
            name="body"
            readOnly={quotePending}
            aria-label="Post text"
            required={editor.startsWith("edit")}
            maxLength={2200}
            defaultValue={editor.startsWith("edit") ? p.body : ""}
            placeholder="Add your take or repost as is"
          />
          <button disabled={quotePending} className={styles.cta} aria-busy={quotePending}>
            {quotePending ? "Saving…" : editor.startsWith("edit") ? "Save changes" : "Repost"}
          </button>
          <button type="button" disabled={quotePending} onClick={() => { if (!quoteLock.current) edit(""); }}>
            Cancel
          </button>
        </form>
      )}
      <div className={styles.postActions}>
        <button
          aria-label={"Like post by " + author + ", " + p.likes + (p.likes === 1 ? " like" : " likes")}
          aria-pressed={p.liked}
          onClick={() => act(p.liked ? "unlike" : "like", p.id)}
        >
          <Heart fill={p.liked ? "#db163c" : "none"} /> {p.likes}
        </button>
        <button disabled={!formsReady} aria-label={"Comment on post by " + author} onClick={() => document.getElementById("reply-" + p.id)?.focus()}>
          <MessageCircle /> {p.replies.length}
        </button>
        <button
          aria-label={"Share post by " + author}
          onClick={async () => {
            const url = location.origin + root + "?view=post&id=" + p.id;
            try {
              if (navigator.share) await navigator.share({ url });
              else {
                await navigator.clipboard.writeText(url);
                warn("Link copied");
              }
            } catch {
              warn("Link was not shared.");
            }
          }}
        >
          <Send />
        </button>
        {!p.story && !p.quote && <button disabled={busy||quotePending} onClick={() => { if (!quoteLock.current) edit("quote" + p.id); }}>Quote</button>}
        <button
          aria-label={"Save post by " + author}
          aria-pressed={p.saved}
          style={{ marginLeft: "auto" }}
          onClick={() => act(p.saved ? "unsave" : "save", p.id)}
        >
          <Bookmark fill={p.saved ? "currentColor" : "none"} />
        </button>
      </div>
      {collections && p.saved && <form key={p.collection??""} onSubmit={async e=>{
        e.preventDefault();
        const input=String(new FormData(e.currentTarget).get("collection")??"").trim();
        await act("collect",p.id,input);
      }}>
        <input name="collection" defaultValue={p.collection??""} list={"folders-"+p.id}
          aria-label="Collection name" placeholder="New or existing collection" maxLength={48}/>
        <datalist id={"folders-"+p.id}>{collections.map(c=><option key={c} value={c}/>)}</datalist>
        <button disabled={busy}>Organize</button>
        {p.collection && <button type="button" disabled={busy} onClick={()=>act("collect",p.id,"")}>Unfile</button>}
      </form>}
      {!!contacts?.length && (
        <div>
          <button aria-expanded={sharing} onClick={()=>{setSent("");setSharing(!sharing)}}>Send in messages</button>
          {sharing && <div aria-label="Share with a mutual follow" className={styles.row}>
            {contacts.map(c=><button key={c.id} disabled={busy} onClick={async()=>{
              if(await act("share_post", c.id, p.id)){
                setSharing(false);
                setSent("Sent to @"+c.name);
              }
            }}>Send to @{c.name}</button>)}
          </div>}
          {sent && <small role="status">{sent}</small>}
        </div>
      )}
      {p.replies.map((r, i) => (
        <p className={styles.reply} key={r.id ?? i} style={r.parent?{marginLeft:20,borderLeft:"2px solid currentColor",paddingLeft:10}:undefined}>
          {r.parent && <small>↳ </small>}
          <strong>{r.name}</strong> {r.body}{" "}
          {!r.parent && r.id && <button disabled={!formsReady || commentPending} aria-label={"Reply to @"+r.name} onClick={()=>{
            if (commentLock.current) return;
            setParent(r.id!);
            document.getElementById("reply-"+p.id)?.focus();
          }}>Reply</button>}
          {!r.mine&&r.id&&<Report kind="reply" id={r.id} act={act}/>}
          {r.removable && r.id && <button onClick={() => act("remove_reply", r.id)}>Remove</button>}
        </p>
      ))}
      <form className={styles.commentForm} aria-busy={!formsReady || commentPending}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!formsReady) return;
          const f = e.currentTarget;
          const body = String(new FormData(f).get("body") ?? "").trim();
          if (!body) { warn("Write a comment first."); return; }
          if(parent && !replying){warn("Comment unavailable. Cancel the reply to post a new comment.");return;}
          if (commentLock.current) return;
          commentLock.current = true;
          setCommentPending(true);
          try {
            if (await act(parent?"thread":"reply", parent??p.id, body)) {
              f.reset();
              setParent(null);
            }
          } finally { commentLock.current = false; setCommentPending(false); }
        }}
      >
        {parent && <div><small>{replying ? "Replying to @"+replying.name : "Comment unavailable"}</small>
          <button type="button" disabled={commentPending} onClick={()=>{if(!commentLock.current)setParent(null)}}>Cancel reply</button></div>}
        <input
          id={"reply-" + p.id}
          name="body"
          disabled={!formsReady}
          readOnly={commentPending}
          aria-label={"Comment on " + author + "’s post"}
          required
          maxLength={500}
          placeholder={formsReady ? "Add a comment…" : "Preparing comments…"}
        />
        <button disabled={!formsReady || commentPending} aria-busy={commentPending}>{commentPending ? "Posting…" : "Post"}</button>
      </form>
    </article>
  );
}
