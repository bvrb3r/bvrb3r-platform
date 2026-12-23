"use client";
import { forgetDraft, readDraft, rememberDraft, type UploadDraft } from "./upload-draft";
import { createReactionQueue } from "./reaction-queue";
import { clearStep, readStep } from "@/components/auth/signup-progress-state";
import { ChooseUsername } from "@/components/auth/username-field";
import { LogoutButton } from "@/components/auth/logout-button";
import { FeedEmpty } from "./feed-empty";
import { CreatorInsights } from "./creator-insights";
import { subscribeToSignals } from "./social-signals";
import { LiveRehearsal } from "./live-rehearsal";
import { SafetyCenter, Report } from "./social-safety";
import { SocialPrivacy } from "./social-privacy";
import { MediaPreview, prepareAttachments } from "./media-preview";
import { Clips, StoryViewer } from "./social-media";
import { ProfessionalMark } from "./professional-mark";
import { Portrait, PhotoEditor } from "./portrait";
import { SavedLibrary, SearchTools } from "./social-library";
import { HomeSuggestions } from "./home-suggestions";
import { Connections, Suggestions } from "./social-connections";
import { SocialPost } from "./social-post";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Clapperboard, Heart, Home, MessageCircle, Plus, Search, UserRound } from "lucide-react";
import type { Community, Entry } from "@/lib/community/model";
import styles from "./community.module.css";

const root = "/dashboard/client";
const tabs = [
  ["Home", "home", Home],
  ["Discover", "discover", Search],
  ["Create", "create", Plus],
  ["Activity", "activity", Heart],
  ["Profile", "profile", UserRound],
] as const;
export function ClientCommunity({
  viewerId,
  name,
  initial,
  view,
  subject = null,
  page = 0,
  term = "",
}: {
  term?: string;
  subject?: string | null;
  page?: number;
  viewerId?: string;
  name: string;
  initial: Community | null;
  view: string;
}) {
  const [welcome, showWelcome] = useState(false);
  useEffect(() => {
    if (viewerId && view === "home" && initial && !page && readStep("welcome")?.value === viewerId) {
      showWelcome(true);
      clearStep("welcome");
    }
  }, [viewerId, view, initial, page]);
  const [data, set] = useState(initial),
    [busy, lock] = useState(false),
    [error, warn] = useState("");
  const [filter,onFilter]=useState("All");
  const [query, search] = useState(term),
    [story, show] = useState("");
  const [editor, edit] = useState("");
  const [caption, write] = useState(
    view === "create" && term ? "#" + term + " " : (initial?.draft ?? ""),
  );
  const [compose, format] = useState("post");
  useEffect(() => {
    set(initial);
    warn("");
    show("");
  }, [initial, view]);
  const [available,offer]=useState<UploadDraft>();
  const [restored,restore]=useState<UploadDraft>();
  const [preparing,prepare]=useState(false);
  const [failedUpload,retryUpload]=useState(false);
  const owner=initial?.person?.id;
  useEffect(()=>{
    if(!owner||view!=="create")return;
    let active=true;
    void readDraft(owner).then(d=>{if(active)offer(d)}).catch(()=>{});
    return ()=>{active=false};
  },[owner,view]);
  const publishing = useRef(false);
  const publishToken = useRef("");
  const revision = useRef(0);
  const sending = useRef(false);
  const reactions = useRef(createReactionQueue());
  const [denied, deny] = useState(false);
  function clearPrivateView() {
    ++revision.current;
    reactions.current.close();
    deny(true);
    set(null);
    append([]);
    show("");
    write("");
    edit("");
    warn("");
  }
  const person = data?.person;
  const [extra, append] = useState<Entry[][]>([]);
  const [loading, pending] = useState(false);
  const [failed, retry] = useState(false);
  const sentinel = useRef<HTMLButtonElement>(null);
  const tail = extra.at(-1) ?? data?.posts ?? [];
  const items = Array.from(
    new Map([...(data?.posts ?? []), ...extra.flat()].map((p) => [p.id, p])).values(),
  );
  const feedView = ["trending", "home", "nearby", "following"].includes(view);
  const activeTab = feedView || ["topic","clips"].includes(view) ? "home"
    : ["settings","access","edit","studio","archive","saved","followers","connections"].includes(view) ? "profile"
    : view;
  const more = !!data && feedView && tail.length === 30 && page + extra.length < 10000;
  useEffect(() => {
    append([]);
    retry(false);
    pending(false);
  }, [initial, view, term, page, subject]);
  useEffect(() => {
    if (!more || busy) return;
    if (!loading) {
      if (failed || !sentinel.current || typeof IntersectionObserver === "undefined") return;
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) pending(true);
        },
        { rootMargin: "300px" },
      );
      observer.observe(sentinel.current);
      return () => observer.disconnect();
    }
    const controller = new AbortController();
    const body = new FormData();
    body.set("op", "read");
    body.set("view", view);
    body.set("q", term);
    body.set("page", String(page + extra.length + 1));
    void fetch("/api/community", { method: "POST", body, signal: controller.signal })
      .then(async (r) => {
        if (controller.signal.aborted) return;
        if (!controller.signal.aborted && (r.status === 401 || r.status === 403)) {
          clearPrivateView();
          return;
        }
        if (!r.ok) throw Error();
        const next: Community = await r.json();
        if (!Array.isArray(next.posts)) throw Error();
        if (!controller.signal.aborted) {
          append((prev) => [...prev, next.posts]);
          retry(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) retry(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) pending(false);
      });
    return () => controller.abort();
  }, [view, more, term, page, extra.length, loading, busy, failed]);
  const alerts =
    data?.events.filter((e) => !data.readThrough || Date.parse(e.created) > Date.parse(data.readThrough))
      .length ?? 0;
  useEffect(() => {
    if (
      denied ||
      !initial ||
      busy ||
      ![
        "clips",
        "chat",
        "inbox",
        "settings",
        "followers",
        "notifications",
        "activity",
        "home",
        "nearby",
        "following",
        "member",
        "profile",
        "post",
        "saved",
      ].includes(view)
    )
      return;
    const controller = new AbortController();
    let running = false;
    let queued = false;
    const refresh = async () => {
      if (document.hidden || controller.signal.aborted) return;
      if (running) {
        queued = true;
        return;
      }
      running = true;
      const current = ++revision.current;
      const f = new FormData();
      f.set("op", view === "chat" && subject ? "seen" : "read");
      f.set("q", term);
      f.set("view", view);
      f.set("page", String(page));
      if (subject) {
        f.set("id", subject);
        f.set("target", subject);
      }
      try {
        const r = await fetch("/api/community", { method: "POST", body: f, signal: controller.signal });
        if (!controller.signal.aborted && (r.status === 401 || r.status === 403)) {
          clearPrivateView();
          return;
        }
        if (!r.ok) throw Error();
        const updated = await r.json();
        if (current === revision.current && !controller.signal.aborted) set(updated);
      } catch {
        if (!controller.signal.aborted) warn("Refresh failed. Check your connection.");
      } finally {
        running = false;
        if (queued && !controller.signal.aborted) {
          queued = false;
          void refresh();
        }
      }
    };
    if (view === "chat") void refresh();
    const unsubscribe = subscribeToSignals(refresh);
    const timer = setInterval(refresh, view === "chat" ? 12000 : 180000);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      unsubscribe();
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [denied, initial, busy, page, view, subject, term]);
  const initials = name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2);
  async function act(op: string, target?: string, content = "", form = new FormData()) {
    if (denied || !data) return false;
    if (target && ["like", "unlike", "save", "unsave"].includes(op)) {
      if (!sending.current || reactions.current.hasPending()) {
        if (!reactions.current.hasPending()) warn("");
        return reactions.current.enqueue(op, target, () => sendAction(op, target, content, form));
      }
    }
    if (sending.current || reactions.current.hasPending()) {
      warn("Please wait for the current action to finish and try again.");
      return false;
    }
    return sendAction(op, target, content, form);
  }
  async function sendAction(op: string, target: string | undefined, content: string, form: FormData) {
    sending.current = true;
    ++revision.current;
    lock(true);
    if (!reactions.current.hasPending()) warn("");
    const index =
      target && !data?.posts.some((p) => p.id === target)
        ? extra.findIndex((batch) =>
            batch.some((p) => p.id === target || p.replies.some((r) => r.id === target)),
          )
        : -1;
    form.set("q", term);
    form.set("view", view);
    form.set("page", String(page + index + 1));
    if (subject) form.set("id", subject);
    form.set("op", op);
    if (target) form.set("target", target);
    form.set("content", content);
    try {
      const r = await fetch("/api/community", { method: "POST", body: form });
      if (r.status === 401 || r.status === 403) {
        clearPrivateView();
        return false;
      }
      if (!r.ok) throw Error();
      const result: Community = await r.json();
      if (["block", "mute", "unfollow", "follow", "reset_feed", "report"].includes(op)) {
        append([]);
        if (index >= 0) {
          location.reload();
          return true;
        }
      }
      if(op.startsWith("report"))warn("Report received. Track it in Settings.");
      if (index < 0) set(result);
      else append((prev) => prev.map((batch, i) => (i === index ? result.posts : batch)));
      return true;
    } catch {
      warn("Could not save. Check your connection and try again.");
      return false;
    } finally {
      sending.current = false;
      lock(false);
    }
  }
  const feed = items.filter((p) => !p.story || view === "post");
  const topics = data?.topics ?? [];
  const suggestions = Array.from(
    new Set([
      ...topics,
      ...(data?.popular ?? []).map((t) => t.tag),
      "barberculture",
      "tampa",
      "music",
      "sports",
      "beauty",
      "fashion",
      "gaming",
      "comedy",
      "business",
    ]),
  );
  const topicLink = (tag: string) => "?view=topic&q=" + encodeURIComponent(tag.toLowerCase());
  const pageUrl = (n: number) =>
    "?view=" +
    encodeURIComponent(view) +
    "&page=" +
    n +
    (subject ? "&id=" + subject : "") +
    (term ? "&q=" + encodeURIComponent(term) : "");
  const badges = data?.badges;
  const shortcuts = (
    <>
      {badges?.barber && (
        <a href="/dashboard/barber" aria-label="Professional Dashboard">
          <ProfessionalMark kind="barber" />
        </a>
      )}
      {badges?.shop && (
        <a href="/dashboard/owner" aria-label="Business Dashboard">
          <ProfessionalMark kind="shop" />
        </a>
      )}
    </>
  );
  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#social-content">
        Skip to content
      </a>
      <header>
        <Link prefetch={false} className={styles.logo} href={root}>
          BVRB3R
        </Link>
        {shortcuts}
        <Link prefetch={false} aria-label="Notifications" href="/dashboard/client?view=notifications">
          <Heart />
          {alerts > 0 && <small>{alerts}</small>}
        </Link>
        <Link prefetch={false} aria-label="Messages" href="/dashboard/client?view=inbox">
          <MessageCircle />
          {!!data?.unread && <small>{data.unread}</small>}
        </Link>
      </header>
      <main id="social-content" tabIndex={-1} aria-busy={busy || loading}>
        {!data ? (
          <section role="alert">
            <h2>{denied ? "Access interrupted" : "Community is unavailable"}</h2>
            {denied ? (
              <a href="/login">Log in again →</a>
            ) : (
              <button onClick={() => location.reload()}>Retry</button>
            )}
          </section>
        ) : (
          <>
            {error && (
              <div role="status">
                {error} <button onClick={() => warn("")}>Dismiss</button>
              </div>
            )}

            {welcome && view === "home" && (
              <section aria-label="Welcome to BVRB3R" className={styles.welcome}>
                <div className={styles.row}>
                  <h2>Welcome{ name.trim() ? ", " + name.trim().split(/\s+/)[0] : "" }!</h2>
                  <button onClick={()=>showWelcome(false)}>Dismiss</button>
                </div>
                <p>Your feed is ready. What’s one style you’d try next?</p>
                <div className={`${styles.row} ${styles.welcomeActions}`}>
                  <Link prefetch={false} href="/dashboard/client?view=create">Share your first post</Link>
                  <Link prefetch={false} href="/dashboard/client?view=discover">Find creators</Link>
                </div>
                <HomeSuggestions busy={busy} act={act} onDenied={clearPrivateView} />
              </section>
            )}
            {feedView && (
              <>
                <div className={styles.stories}>
                  <Link prefetch={false} href="/dashboard/client?view=story">
                    <b>{initials} +</b>Your story
                  </Link>
                  {items
                    .filter((p) => p.story)
                    .map((p) => (
                      <button key={p.id} onClick={() => show(story === p.id ? "" : p.id)}>
                        <b>{p.name.slice(0, 2)}</b>
                        {p.mine ? "You" : p.name}
                      </button>
                    ))}
                </div>
                {story && <StoryViewer items={items.filter((p) => p.story)} id={story} show={show} />}
                <div className={styles.row}>
                  {[
                    ["For you", "home"],
                    ["Following", "following"],
                    ["Nearby", "nearby"],
                    ["Trending", "trending"],
                  ].map(([label, key]) => (
                    <Link prefetch={false} key={key} aria-current={view === key ? "page" : undefined} href={{pathname:root,query:{view:key}}}>
                      {label}
                    </Link>
                  ))}
                  <Link prefetch={false} href="/dashboard/client?view=clips"><Clapperboard size={16} /> Clips</Link>
                  <Link prefetch={false} href="/dashboard/client?view=topic&q=barberculture">Culture</Link>
                </div>
              </>
            )}
            {view === "clips" && data && <Clips posts={feed} act={act} />}
            {view === "groups" && (
              <>
                <h1>Communities</h1>
                <p>Follow public topics to shape your feed. Tap a topic to join the conversation.</p>
                {suggestions.map((tag) => (
                  <div key={tag} className={styles.row}>
                    <a href={topicLink(tag)}>#{tag}</a>
                    <button
                      className={styles.topic}
                      aria-pressed={topics.includes(tag)}
                      onClick={() => act(topics.includes(tag) ? "leave" : "join", undefined, tag)}
                    >
                      {topics.includes(tag) ? "Joined" : "Join"}
                    </button>
                  </div>
                ))}
              </>
            )}
            {view === "topic" && (
              <>
                {term === "barberculture" ? (
                  <>
                    <h1>Culture</h1>
                    <p>Share a cut, a story or a question. Add #barberculture so people can find your post here.</p>
                    <div className={styles.row}>
                      <Link prefetch={false} href="/dashboard/client?view=studio">Creator Studio</Link>
                      <Link prefetch={false} href="/dashboard/client?view=create">Create or open a draft</Link>
                      <Link href="/dashboard/client/culture">Explore featured posts</Link>
                    </div>
                  </>
                ) : <h1>#{term}</h1>}
                <div className={styles.row}>
                  <button
                    className={styles.topic}
                    disabled={busy}
                    aria-label={topics.includes(term) ? "Leave #" + term : "Join #" + term}
                    aria-pressed={topics.includes(term)}
                    onClick={() => act(topics.includes(term) ? "leave" : "join", undefined, term)}
                  >
                    {topics.includes(term) ? "Joined" : "Join"}
                  </button>
                  <a href={"?view=create&q=" + encodeURIComponent(term)} className={styles.cta}>Create a post</a>
                </div>
              </>
            )}
            {view === "studio" && (
              <>
                <h1>Creator Studio</h1>
                <CreatorInsights insights={data?.insights} />
                <LiveRehearsal />
                <h2>All time</h2>
                <p>Totals for your published posts, excluding your own interactions.</p>
                <div className={styles.stats}>
                  {Object.entries(data?.studio ?? {}).map(([label, count]) => (
                    <div key={label}>
                      <strong>{count}</strong>
                      {label}
                    </div>
                  ))}
                </div>
                <Link prefetch={false} className={styles.line} href="/dashboard/client?view=create">
                  Create or resume draft →
                </Link>
              </>
            )}
            {view === "member" &&
              (!person ? (
                <p>Profile unavailable.</p>
              ) : (
                <>
                  <Portrait src={person.avatar} size={88} />
                  <h1>{data?.username ? `@${data.username}` : person.name}</h1>
                  <div className={styles.row}>
                    {person.badges.barber && <ProfessionalMark kind="barber" />}
                    {person.badges.shop && <ProfessionalMark kind="shop" />}
                    {person.city}
                    {!person.mine && (
                      <button onClick={() => act(person.following ? "unfollow" : "follow", person.id)}>
                        {person.following ? "Unfollow" : person.followsYou ? "Follow back" : "Follow"}
                      </button>
                    )}
                    {person.invite==="allowed" && <button disabled={busy} onClick={()=>act("ask_chat",person.id)}>Request to message</button>}
                    {person.invite==="pending" && <button disabled={busy} onClick={()=>act("withdraw_chat",person.id)}>Withdraw message request</button>}
                    {person.chat && <a href={"?view=chat&id=" + person.id}>Message →</a>}
                  </div>
                  <p>{person.bio}</p>
                  {person.barberId && (
                    <a
                      className={styles.line}
                      href={"/booking/new?barberId=" + encodeURIComponent(person.barberId)}
                    >
                      Book with {person.name} →
                    </a>
                  )}
                  {person.shops.map((s, i) => (
                    <a
                      key={i}
                      className={styles.line}
                      href={"/dashboard/client/search?type=shops&q=" + encodeURIComponent(s.name)}
                    >
                      {s.name} · {s.city} →
                    </a>
                  ))}
                  {!person.mine&&<Report kind="member" id={person.id} act={act}/>}
                  {!person.mine && <button onClick={() => act("block", person.id)}>Block member</button>}
                </>
              ))}
            {view === "inbox" && (
              <>
                <h1>Messages</h1>
                <Link className={styles.line} href="/dashboard/client/messages">
                  Bookings, shops and support →
                </Link>
                {!!data?.invites?.length && <section aria-label="Message requests">
                  <h2>Message requests</h2>
                  <p>Accepting follows this person back and lets you message each other.</p>
                  {data.invites.map(c=><article key={c.id}>
                    <a href={"?view=member&id="+c.id}>@{c.name}</a>
                    <div className={styles.row}>
                      <button disabled={busy} onClick={()=>act("accept_chat",c.id)}>Follow back and accept</button>
                      <Report kind="invite" id={c.id} act={act}/>
                      <button disabled={busy} onClick={()=>act("decline_chat",c.id)}>Decline</button>
                      <button disabled={busy} onClick={()=>act("block",c.id)}>Block</button>
                    </div>
                  </article>)}
                </section>}
                <h2>Personal conversations</h2>
                <p>
                  {data?.inbox === "off"
                    ? "Personal messages are off."
                    : "You can message people who follow you back."}
                </p>
                {data?.contacts?.map((c) => (
                  <a key={c.id} className={styles.line} href={"?view=chat&id=" + c.id}>
                    {c.name} {c.unread ? c.unread + " new" : "→"}
                  </a>
                ))}
                <Link prefetch={false} className={styles.line} href="/dashboard/client?view=followers">
                  View followers →
                </Link>
                <Link prefetch={false} className={styles.line} href="/dashboard/client?view=settings">
                  Message preferences →
                </Link>
              </>
            )}
            {(view === "followers" || view === "connections") && (
              <>
              {view==="followers" && <details><summary>Remove a follower</summary>{data?.followers?.slice(0,50).map(c=>
                <button key={c.id} disabled={busy} onClick={()=>{if(confirm("Remove @"+c.name+" from your followers?"))void act("remove_follower",c.id)}}>Remove @{c.name}</button>)}</details>}
              <Connections view={view} page={page} people={view === "followers" ? data?.followers : data?.followingList} />
              </>
            )}
            {view === "chat" && (
              <>
                <Link prefetch={false} href="/dashboard/client?view=inbox">← Messages</Link>
                {person?.chat ? (
                  <>
                    <h1>{person.name}</h1>
                    <div aria-live="polite">
                      {data?.messages?.map((m) => (
                        <article key={m.id} style={{ textAlign: m.mine ? "right" : "left" }}>
                          <small>
                            {m.mine ? "You" : person.name} ·{" "}
                            {new Date(m.created).toISOString().slice(0, 16).replace("T", " ")} UTC{" "}
                            {m.mine && m.seen ? " · Seen" : ""}
                          </small>
                          {!m.mine&&<Report kind="message" id={m.id} act={act}/>}
                          {m.shared ? (m.link ? <a className={styles.line} href={"?view=post&id="+m.link}>View shared post →</a> : <p>Shared post unavailable</p>) : <p>{m.body}</p>}
                        </article>
                      ))}
                    </div>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const f = e.currentTarget;
                        if (await act("message", person.id, String(new FormData(f).get("text"))))
                          f.reset();
                      }}
                    >
                      <input
                        name="text"
                        required
                        maxLength={1500}
                        aria-label="Message"
                        placeholder="Message…"
                      />
                      <button disabled={busy}>Send</button>
                    </form>
                    <button onClick={() => act("block", person.id)}>Block member</button>
                  </>
                ) : (
                  <p>This conversation is unavailable.</p>
                )}
              </>
            )}
            {view === "edit" && person && (
              <>
                <h1>Edit bio</h1>
                <form
                  className={styles.stack}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (await act("bio", undefined, String(new FormData(e.currentTarget).get("bio"))))
                      location.assign("?view=profile");
                  }}
                >
                  <textarea
                    name="bio"
                    defaultValue={person.bio ?? ""}
                    aria-label="Public bio"
                    maxLength={160}
                  />
                  <button className={styles.cta} disabled={busy}>
                    Save bio
                  </button>
                </form>
              </>
            )}
            {view === "nearby" && !person?.city && (
              <p>Add your public city and state in Account details to see nearby posts.</p>
            )}
            {view === "discover" && (
              <>
                <h1>Discover</h1>
                <form method="get">
                  <input type="hidden" name="view" value="discover" />
                  <input
                    name="q"
                    maxLength={80}
                    type="search"
                    aria-label="Search posts and people"
                    placeholder="Search posts and people"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                  <button>Search</button>
                </form>
                <div className={styles.row}>
                  <Link prefetch={false} href="/dashboard/client?view=clips">Clips</Link>
                  <Link prefetch={false} href="/dashboard/client?view=groups">Communities</Link>
                  <a href="/booking/new">Book a cut</a>
                  <a href="/dashboard/client/store">Shop products</a>
                </div>
                <a
                  className={styles.line}
                  href={"/dashboard/client/search?q=" + encodeURIComponent(query)}
                >
                  Find barbers and shops →
                </a>
                <SearchTools key={person?.id??""} viewer={person?.id??""} term={term} filter={filter} onFilter={onFilter}/>
                {filter==="People" && !data?.people?.length && <p>No matching people yet.</p>}
                {!term && <Suggestions people={data?.suggested} busy={busy} act={act} />}
                {filter!=="Posts" && data?.people?.map((c) => (
                  <a className={styles.line} key={c.id} href={"?view=member&id=" + c.id}>
                    @{c.name} →
                  </a>
                ))}
                <div className={styles.row}>
                  {suggestions.slice(0, 6).map((tag) => (
                    <a className={styles.topic} key={tag} href={topicLink(tag)}>
                      #{tag}
                    </a>
                  ))}
                </div>
              </>
            )}
            {(view === "create" || view === "story") && (
              <>
                <h1>Create</h1>
                {available&&owner&&<section>
                  <p>One draft saved on this device</p>
                  <button onClick={()=>{
                    restore(available);write(available.caption);format(available.story?"story":"post");
                    publishToken.current=available.token;offer(undefined);retryUpload(false);
                  }}>Restore saved draft</button>
                  <button onClick={async()=>{
                    try{await forgetDraft(owner);offer(undefined);}catch{warn("Could not remove this draft.");}
                  }}>Discard saved draft</button>
                </section>}
                <form onChange={()=>{publishToken.current="";retryUpload(false);}}
                  className={styles.stack}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    if (publishing.current) return;
                    publishing.current=true;
                    prepare(true);
                    try {
                      const kind=view==="story"?"story":compose;
                      publishToken.current ||= crypto.randomUUID();
                      f.set("token",publishToken.current);
                      await prepareAttachments(f,kind==="story");
                      if(await act(kind,undefined,String(f.get("body")),f)){
                        if(owner){
                          const saved=await readDraft(owner).catch(()=>undefined);
                          if(saved?.token===f.get("token"))await forgetDraft(owner).catch(()=>{});
                        }
                        location.assign(root);
                      }else retryUpload(true);
                    } catch(err) {
                      warn(err instanceof Error && err.message.startsWith("Choose") ? err.message : "Could not prepare media. Try smaller files under 4 MB combined.");
                    } finally { publishing.current=false; prepare(false); }
                  }}
                >
                  {view === "story" ? (
                    <strong>Story · 24 hours</strong>
                  ) : (
                    <select value={compose} aria-label="Publish as" onChange={(e) => format(e.target.value)}>
                      <option value="post">Post</option>
                      <option value="story">Story · 24 hours</option>
                    </select>
                  )}
                  <textarea
                    name="body"
                    required
                    value={caption}
                    onChange={(e) => write(e.target.value)}
                    maxLength={2200}
                    placeholder="What’s happening?"
                    aria-label="Caption"
                  />
                  {view === "create" && compose === "post" && (
                    <button
                      type="button"
                      disabled={busy || !data}
                      onClick={async () => {
                        if (await act("draft", undefined, caption))
                          warn("Text draft saved. Add media when publishing.");
                      }}
                    >
                      Save text draft
                    </button>
                  )}
                  <MediaPreview key={restored?.token??"fresh"} draft={restored} onEdit={()=>{publishToken.current="";}} story={view==="story"||compose==="story"} />
                  {view==="create"&&owner&&<>
                    <button type="button" disabled={busy||preparing} onClick={async e=>{
                      const form=e.currentTarget.form;
                      if(!form)return;
                      const fields=new FormData(form);
                      const files=fields.getAll("media").filter((x):x is File=>x instanceof File&&x.size>0);
                      if(!files.length){warn("Choose media before saving an upload draft.");return;}
                      if(!confirm("Save one draft including media on this browser? This replaces your previous draft. Only use a trusted device."))return;
                      publishToken.current ||= crypto.randomUUID();
                      const draft={owner,files,token:publishToken.current,caption,story:compose==="story",
                        descriptions:fields.getAll("description").map(String),square:fields.get("crop")==="square",mono:fields.get("color")==="mono",
                        expires:Date.now()+86400000};
                      try{await rememberDraft(draft);offer(draft);warn("Draft saved. Restore it from Create within 24 hours.");}
                      catch{warn("Could not save on this device. Keep this tab open to retry.");}
                    }}>Save media draft on device</button>
                    <small>Local drafts remain on this browser after sign-out. Expired drafts are removed the next time you open Create.</small>
                  </>}
                  {failedUpload&&<p role="status">Check your connection and retry without changing your post. A repeat request won’t publish it twice.</p>}
                  <p>{data?.locked?"Visible to approved followers.":"Subject to your account privacy settings."}</p>
                  <button className={styles.cta} disabled={busy || preparing || !data}>
                    {busy||preparing ? "Publishing…" : failedUpload?"Retry publish":"Publish"}
                  </button>
                </form>
              </>
            )}
            {view === "profile" && (
              <>
                <Portrait src={person?.avatar} size={88} />
                <h1>{name}</h1>
                <PhotoEditor hasPhoto={!!person?.avatar} />
                <small>User Account</small>
                {data?.username !== undefined && <ChooseUsername key={data.username} current={data.username} />}
                <p>{person?.bio}</p>
                <div className={styles.row}>
                  <Link prefetch={false} href="/dashboard/client?view=edit">Edit bio</Link>
                  <Link prefetch={false} href="/dashboard/client?view=followers">Followers</Link>
                  <Link prefetch={false} href="/dashboard/client?view=connections">Following</Link>
                </div>
                <div className={styles.row}>
                  {shortcuts}
                  <Link prefetch={false} href="/dashboard/client?view=settings">Settings →</Link>
                </div>
                <Link prefetch={false} className={styles.line} href="/dashboard/client?view=studio">
                  Creator Studio →
                </Link>
                <Link prefetch={false} className={styles.line} href="/dashboard/client?view=groups">
                  Communities →
                </Link>
                <Link prefetch={false} className={styles.line} href="/dashboard/client?view=activity">
                  Activity →
                </Link>
                <Link prefetch={false} className={styles.line} href="/dashboard/client?view=saved">
                  Saved posts →
                </Link>
                <Link className={styles.line} href="/dashboard/client/profile">
                  Account details →
                </Link>
                <Link prefetch={false} className={styles.line} href="/dashboard/client?view=archive">Archived posts →</Link>
                <h2>My posts</h2>
              </>
            )}
            {view === "settings" && (
              <>
                <h1>Settings</h1>
                <Link prefetch={false} className={styles.line} href="/dashboard/client?view=profile">Back to profile</Link>
                {data&&<SafetyCenter act={act} data={data}/>} 
                {data&&<SocialPrivacy act={act} data={data} busy={busy}/>} 
                <Link prefetch={false} className={styles.line} href="/dashboard/client?view=access">
                  Professional Access →
                </Link>
                <Link className={styles.line} href="/dashboard/account/privacy">
                  Privacy, data and account deletion →
                </Link>
                <button
                  className={styles.line}
                  onClick={() =>
                    confirm(
                      "Reset followed topics, video preferences and hidden creator and post suggestions?",
                    ) && act("reset_feed")
                  }
                >
                  Reset topics and video preferences
                </button>
                {data && (
                  <label className={styles.line}>
                    Who can message you
                    <select
                      value={data.inbox ?? "mutual"}
                      disabled={busy}
                      onChange={(e) => act("inbox", undefined, e.target.value)}
                    >
                      <option value="mutual">People you follow who follow you back</option>
                      <option value="off">Off</option>
                    </select>
                  </label>
                )}
                {data && data.inbox!=="off" && (
                  <div>
                    <button className={styles.line} disabled={busy} aria-pressed={!!data.acceptRequests}
                      onClick={()=>act("request_setting",undefined,data.acceptRequests?"no":"yes")}>
                      Message requests · {data.acceptRequests?"On":"Off"}
                    </button>
                    <p>Allow followers to ask to chat. No message text is sent until you follow back. Switching this off closes pending requests.</p>
                  </div>
                )}
                {data?.hidden.map((u) => (
                  <button
                    className={styles.line}
                    key={u.kind + u.id}
                    onClick={() => act("un" + u.kind, u.id)}
                  >
                    {u.kind === "mute" ? "Unmute" : "Unblock"} {u.name}
                  </button>
                ))}
                <LogoutButton className="mt-6" />
              </>
            )}
            {view === "access" && (
              <>
                <h1>Professional Access</h1>
                <p>
                  Your User Account includes social features. Apply for barber or shop access here, or
                  keep using Home without applying.
                </p>
                {data &&
                  (["barber", "shop"] as const).map((k) => {
                    const status = data.requests[k],
                      title = k === "barber" ? "Barber" : "Shop Owner";
                    return (
                      <article key={k}>
                        <h2>{title}</h2>
                        {badges?.[k] ? (
                          <a
                            className={styles.line}
                            href={k === "barber" ? "/dashboard/barber" : "/dashboard/owner"}
                          >
                            Approved · Open dashboard →
                          </a>
                        ) : (
                          <>
                            {status && <p role="status">{status.replaceAll("_", " ")}</p>}
                            {(!status || ["needs_update", "rejected"].includes(status)) && (
                              <form
                                className={styles.stack}
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  void act(
                                    "apply",
                                    undefined,
                                    k + ":" + new FormData(e.currentTarget).get("body"),
                                  );
                                }}
                              >
                                <label>
                                  {k === "barber" ? "Professional name and city" : "Shop name and city"}
                                  <input name="body" required minLength={3} maxLength={500} />
                                </label>
                                <p>Do not include identity documents or license numbers.</p>
                                <button className={styles.cta} disabled={busy}>
                                  Apply as {title}
                                </button>
                              </form>
                            )}
                          </>
                        )}
                      </article>
                    );
                  })}
              </>
            )}
            {(view === "notifications" || view === "activity") && (
              <>
                <h1>{view === "activity" ? "Activity" : "Notifications"}</h1>
                {alerts > 0 && <button onClick={() => act("clear_alerts")}>Mark all as read</button>}
                {!data?.events.length && <p>No new likes, replies or mentions.</p>}
                {data?.events.map((e, i) => (
                  <a className={styles.line} key={i} href={"?view=post&id=" + e.id}>
                    {e.name} {e.kind === "mention" ? "mentioned you in" : e.kind === "like" ? "liked" : "replied to"} “{e.preview}”
                  </a>
                ))}
                {view === "activity" && (
                  <>
                    <Link prefetch={false} className={styles.line} href="/dashboard/client?view=followers">Followers →</Link>
                    <Link prefetch={false} className={styles.line} href="/dashboard/client?view=settings">Follow requests · {data?.followQueue?.filter(c=>c.incoming).length??0}</Link>
                    <Link prefetch={false} className={styles.line} href="/dashboard/client?view=saved">Saved posts →</Link>
                    <details>
                      <summary>Bookings and account activity</summary>
                      <a className={styles.line} href="/dashboard/client/store">
                        Orders →
                      </a>
                      <Link className={styles.line} href="/dashboard/client/activity">
                        My appointments →
                      </Link>
                      <Link prefetch={false} className={styles.line} href="/dashboard/client?view=access">
                        Application status →
                      </Link>
                    </details>
                  </>
                )}
              </>
            )}
            {view === "home" && !welcome && !feed.length && <HomeSuggestions busy={busy} act={act} onDenied={clearPrivateView} />}
            {view === "saved" && <SavedLibrary names={data?.collections??[]} term={term} act={act} busy={busy}/>}
            {view === "archive" && <h1>Archived posts</h1>}
            {[
              "home",
              "nearby",
              "following",
              "trending",
              "topic",
              "discover",
              "profile",
              "archive",
              "saved",
              "member",
              "post",
            ].includes(view) && filter!=="People" &&
              data &&
              (feed.length ? (
                feed.map((post) => (
                  <SocialPost
                    key={post.id}
                    collections={view==="saved"?data.collections:undefined}
                    contacts={data.contacts}
                    post={post}
                    name={name}
                    busy={busy}
                    editor={editor}
                    edit={edit}
                    warn={warn}
                    act={act}
                    topicLink={topicLink}
                    root={root}
                  />
                ))
              ) : (
                view==="archive"?<p>No archived posts yet.</p>:<FeedEmpty view={view} term={term} />
              ))}
            {data &&
              (feedView ||
                ["topic", "discover", "clips", "member", "profile", "chat", "saved", "archive"].includes(view)) && (
                <div className={styles.row}>
                  {page > 0 && <a href={pageUrl(page - 1)}>← Newer</a>}
                  {failed && <span role="alert">Could not load more posts.</span>}
                  {more && (
                    <button ref={sentinel} disabled={busy || loading} onClick={() => pending(true)}>
                      {loading ? "Loading posts…" : failed ? "Retry loading posts" : "Load more posts"}
                    </button>
                  )}
                  {!feedView &&
                    (view === "chat" ? data.messages?.length === 50 : items.length === 30) && (
                      <a href={pageUrl(page + 1)}>Older →</a>
                    )}
                </div>
              )}
          </>
        )}
      </main>
      <nav aria-label="Social navigation">
        {tabs.map(([label, key, Icon]) => (
          <Link
            prefetch={false}
            key={key}
            href={key === "home" ? root : {pathname:root,query:{view:key}}}
            aria-current={activeTab === key ? "page" : undefined}
          >
            <Icon size={23} />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
