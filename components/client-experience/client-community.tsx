"use client";
import { forgetDraft, readDraft, rememberDraft, type UploadDraft } from "./upload-draft";
import { createReactionQueue } from "./reaction-queue";
import { clearStep, readStep } from "@/components/auth/signup-progress-state";
import { ChooseUsername } from "@/components/auth/username-field";
import { LogoutButton } from "@/components/auth/logout-button";
import { FeedPager, type Chunk } from "./feed-pager";
import { FeedEmpty } from "./feed-empty";
import { CreatorInsights } from "./creator-insights";
import { resetDashboardSignals, subscribeToSignals } from "./social-signals";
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
import { SocialAction } from "./social-action";
import { LimitSocialPrefetch, SocialLink } from "./social-link";
import { SocialNavigation } from "./social-navigation";
import { enableSocialQaMetrics, recordSocialQaPageReady } from "./social-qa-metrics";
import Form from "next/form";
import { PhotoViewer, syncPhotoHints } from "./dashboard-photo";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Clapperboard, Heart, MessageCircle, Search } from "lucide-react";
import type { Community, Entry } from "@/lib/community/model";
import styles from "./community.module.css";

const root = "/dashboard/client";

// Streamed HTML can arrive before React owns form submission. Keep native
// submits disabled through hydration without delaying client-only navigation.
const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

function isCommunitySnapshot(value: unknown): value is Community {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<Community>;
  return Array.isArray(result.posts) && Array.isArray(result.events) && Array.isArray(result.hidden)
    && !!result.badges && typeof result.badges === "object"
    && !!result.requests && typeof result.requests === "object"
    && result.posts.every(post => post && typeof post.id === "string" && typeof post.body === "string" && Array.isArray(post.replies) && !!post.badges);
}
export function ClientCommunity({
  dashboardTiming,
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
  dashboardTiming?: string;
  viewerId?: string;
  name: string;
  initial: Community | null;
  view: string;
}) {
  const formsReady = useSyncExternalStore(subscribeToHydration, clientReady, serverReady);
  useEffect(() => {
    enableSocialQaMetrics();
    if (initial) recordSocialQaPageReady(view);
  }, [initial, view]);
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
  const needsReconciliation = useRef(false);
  const [reconcileRequired, setReconcileRequired] = useState(false);
  const messageLock = useRef(false);
  const [messagePending, setMessagePending] = useState(false);
  const reactions = useRef(createReactionQueue());
  // Pending intent is rendered separately from canonical server truth. Each
  // response can reconcile its own operation without erasing a later tap.
  const intentId = useRef(0);
  const [intents, setIntents] = useState<Record<string, { id: number; value: boolean }>>({});
  const [denied, deny] = useState(false);
  useEffect(() => {
    resetDashboardSignals(dashboardTiming && !denied && initial ? viewerId : undefined);
    if (!dashboardTiming) return;
    const sync = () => syncPhotoHints(denied ? undefined : viewerId);
    sync();
    window.addEventListener("pageshow", sync);
    return () => window.removeEventListener("pageshow", sync);
  }, [dashboardTiming, denied, initial, viewerId]);
  function clearPrivateView() {
    ++revision.current;
    reactions.current.close();
    setIntents({});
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
  ).map(p => {
    const like = intents["like:" + p.id]?.value;
    const save = intents["save:" + p.id]?.value;
    return {
      ...p,
      liked: like ?? p.liked,
      likes: Math.max(0, p.likes + (like === undefined || like === p.liked ? 0 : like ? 1 : -1)),
      saved: save ?? p.saved,
    };
  });
  const feedView = ["trending", "home", "nearby", "following"].includes(view);
  const activeTab = feedView || ["topic","clips"].includes(view) ? "home"
    : ["settings","access","edit","studio","archive","saved","followers","connections"].includes(view) ? "profile"
    : view;
  // Keep 30-row action page numbers stable even when each page arrives in slices.
  const windowed = !!viewerId && (view === "home" || view === "discover") && initial?.feedMore !== undefined;
  const [tailState, setTailState] = useState<{ more: boolean; next: boolean }>();
  const currentPage = page + extra.length;
  const within = extra.length ? tailState?.more : data?.feedMore;
  const nextPage = extra.length ? tailState?.next : data?.feedNext ?? (tail.length === 30);
  const canContinue = windowed && !!data && filter !== "People" && (within || (nextPage && currentPage < 10000));
  const nextIndex = currentPage + (within ? 0 : 1);
  const prefix = within ? tail.filter(p => !p.story).map(p => p.id).join(",") : "";
  const more = !windowed && !!data && feedView && tail.length === 30 && page + extra.length < 10000;
  function acceptChunk(chunk: Chunk) {
    if (!within) append(prev => [...prev, chunk.posts]);
    else if (extra.length) append(prev => [...prev.slice(0,-1), [...prev[prev.length - 1], ...chunk.posts]]);
    else {
      set(prev => prev ? { ...prev, posts: [...prev.posts, ...chunk.posts], feedMore: chunk.more, feedNext: chunk.next } : prev);
      return;
    }
    setTailState({more: chunk.more, next: chunk.next});
  }
  useEffect(() => {
    setTailState(undefined);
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
    if (viewerId) body.set("viewer", viewerId);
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
        const next: unknown = await r.json();
        if (!isCommunitySnapshot(next)) throw Error();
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
  }, [viewerId, view, more, term, page, extra.length, loading, busy, failed]);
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
      if (document.hidden || controller.signal.aborted || sending.current || reactions.current.hasPending()) return;
      if (running) {
        queued = true;
        return;
      }
      running = true;
      const current = ++revision.current;
      const f = new FormData();
      if (viewerId) f.set("viewer", viewerId);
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
        const updated: unknown = await r.json();
        if (!isCommunitySnapshot(updated)) throw Error();
        if (current === revision.current && !controller.signal.aborted && !sending.current && !reactions.current.hasPending()) set(updated);
      } catch {
        if (current === revision.current && !controller.signal.aborted && !sending.current && !reactions.current.hasPending() && !needsReconciliation.current) warn("Refresh failed. Check your connection.");
      } finally {
        running = false;
        if (queued && !controller.signal.aborted) {
          queued = false;
          void refresh();
        }
      }
    };
    if (view === "chat") void refresh();
    const unsubscribe = subscribeToSignals(refresh, dashboardTiming ? viewerId : undefined);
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
  }, [viewerId, dashboardTiming, denied, initial, busy, page, view, subject, term]);
  const initials = name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2);
  async function act(op: string, target?: string, content = "", form = new FormData()) {
    if (denied || !data) return false;
    if (needsReconciliation.current) {
      warn("Could not confirm the previous change. Refresh to verify before retrying.");
      return false;
    }
    if (target && ["like", "unlike", "save", "unsave"].includes(op)) {
      const key = (op.endsWith("like") ? "like:" : "save:") + target;
      const id = ++intentId.current;
      setIntents(previous => ({ ...previous, [key]: { id, value: op === "like" || op === "save" } }));
      ++revision.current;
      warn("");
      const ok = await reactions.current.enqueueLatest(key, () => sendAction(op, target, content, form));
      setIntents(previous => {
        if (previous[key]?.id !== id) return previous;
        const next = { ...previous };
        delete next[key];
        return next;
      });
      return ok;
    }
    // Queue independent actions behind writes already in flight. Distinct
    // comments are not automatically replayed on network failure.
    return reactions.current.enqueue(op, target ?? "", () => sendAction(op, target, content, form));
  }
  async function sendAction(op: string, target: string | undefined, content: string, form: FormData) {
    sending.current = true;
    ++revision.current;
    lock(true);
    warn("");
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
    if (viewerId) form.set("viewer", viewerId);
    if (target) form.set("target", target);
    form.set("content", content);
    // A stalled connection must not hold the entire mutation queue indefinitely.
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 20000);
    let receivedResponse = false;
    let outcomeUnknown = false;
    try {
      const r = await fetch("/api/community", { method: "POST", body: form, signal: controller.signal });
      receivedResponse = true;
      if (r.status === 401 || r.status === 403) {
        clearPrivateView();
        return false;
      }
      // Gateway, server, and timeout failures do not prove that a write rolled back.
      outcomeUnknown = r.status >= 500 || r.status === 408 || r.ok;
      if (!r.ok) throw Error();
      const result: unknown = await r.json();
      if (!isCommunitySnapshot(result)) throw Error();
      outcomeUnknown = false;
      if (["block", "mute", "unfollow", "follow", "reset_feed", "report"].includes(op)) {
        append([]);
        if (index >= 0) {
          location.reload();
          return true;
        }
      }
      if(op.startsWith("report"))warn("Report received. Track it in Settings.");
      if (index < 0) set(result);
      else {
        if (windowed && index === extra.length - 1) setTailState({more: false, next: result.posts.length === 30});
        append((prev) => prev.map((batch, i) => (i === index ? result.posts : batch)));
      }
      return true;
    } catch {
      if (!receivedResponse || outcomeUnknown || controller.signal.aborted) {
        // A lost response is not evidence the database rolled back. Cancel queued
        // writes instead of replaying or racing an operation of unknown outcome.
        needsReconciliation.current = true;
        reactions.current.close();
        setIntents({});
        setReconcileRequired(true);
        warn("Could not confirm the previous change. Refresh to verify before retrying.");
      } else warn("Could not save. Check your connection and try again.");
      return false;
    } finally {
      clearTimeout(deadline);
      sending.current = false;
      lock(false);
    }
  }
  const feed = items.filter((p) => !p.story || view === "post");
  // On the preview, prioritize at most one near-viewport photo. The browser
  // schedules the remaining lazy images. Never start a speculative social read.
  const leadPhoto = dashboardTiming && (view === "home" || view === "discover")
    ? feed.slice(0, 2).find(post => post.media && !post.video)?.id : undefined;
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
  const topicLink = (tag: string): `?${string}` => `?view=topic&q=${encodeURIComponent(tag.toLowerCase())}`;
  const pageUrl = (n: number): `?${string}` =>
    `?view=${encodeURIComponent(view)}&page=${n}${subject ? "&id=" + encodeURIComponent(subject) : ""}${term ? "&q=" + encodeURIComponent(term) : ""}`;
  const badges = data?.badges;
  const shortcuts = (
    <>
      {badges?.barber && (
        <SocialLink href="/dashboard/barber" aria-label="Professional Dashboard">
          <ProfessionalMark kind="barber" />
        </SocialLink>
      )}
      {badges?.shop && (
        <SocialLink href="/dashboard/owner" aria-label="Business Dashboard">
          <ProfessionalMark kind="shop" />
        </SocialLink>
      )}
    </>
  );
  return (
    <PhotoViewer.Provider value={dashboardTiming && !denied ? viewerId : undefined}>
    <LimitSocialPrefetch.Provider value={dashboardTiming !== undefined}>
    <div className={styles.shell}>
      <a className={styles.skip} href="#social-content">
        Skip to content
      </a>
      <header>
        <SocialLink className={styles.logo} href={root}>
          BVRB3R
        </SocialLink>
        {shortcuts}
        <SocialLink aria-label={alerts > 0 ? `Notifications, ${alerts} unread` : "Notifications"} href="/dashboard/client?view=notifications">
          <Heart />
          {alerts > 0 && <small>{alerts}</small>}
        </SocialLink>
        <SocialLink aria-label={data?.unread ? `Messages, ${data.unread} unread` : "Messages"} href="/dashboard/client?view=inbox">
          <MessageCircle />
          {!!data?.unread && <small>{data.unread}</small>}
        </SocialLink>
      </header>
      <main id="social-content" data-dashboard-timing={dashboardTiming} tabIndex={-1} aria-busy={busy || loading}>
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
                {error} {reconcileRequired ? <button onClick={() => location.reload()}>Refresh to verify</button> : <button onClick={() => warn("")}>Dismiss</button>}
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
                  <SocialLink href="/dashboard/client?view=create">Share your first post</SocialLink>
                  <SocialLink href="/dashboard/client?view=discover">Find creators</SocialLink>
                </div>
                <HomeSuggestions viewerId={viewerId} busy={busy} act={act} onDenied={clearPrivateView} />
              </section>
            )}
            {feedView && (
              <>
                <div className={styles.stories}>
                  <SocialLink href="/dashboard/client?view=story">
                    <b>{initials} +</b>Your story
                  </SocialLink>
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
                    <SocialLink key={key} aria-current={view === key ? "page" : undefined} href={{pathname:root,query:{view:key}}}>
                      {label}
                    </SocialLink>
                  ))}
                  <SocialLink href="/dashboard/client?view=clips"><Clapperboard size={16} /> Clips</SocialLink>
                  <SocialLink href="/dashboard/client?view=topic&q=barberculture">Culture</SocialLink>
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
                    <SocialLink href={topicLink(tag)}>#{tag}</SocialLink>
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
                      <SocialLink href="/dashboard/client?view=studio">Creator Studio</SocialLink>
                      <SocialLink href="/dashboard/client?view=create">Create or open a draft</SocialLink>
                      <SocialLink href="/dashboard/client/culture">Explore featured posts</SocialLink>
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
                  <SocialLink href={`?view=create&q=${encodeURIComponent(term)}`} className={styles.cta}>Create a post</SocialLink>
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
                <SocialLink className={styles.line} href="/dashboard/client?view=create">
                  Create or resume draft →
                </SocialLink>
              </>
            )}
            {view === "member" &&
              (!person ? (
                <p>Profile unavailable.</p>
              ) : (
                <>
                  <Portrait src={person.avatar} name={person.name} size={88} />
                  <h1>{data?.username ? `@${data.username}` : person.name}</h1>
                  <div className={styles.row}>
                    {person.badges.barber && <ProfessionalMark kind="barber" />}
                    {person.badges.shop && <ProfessionalMark kind="shop" />}
                    {person.city}
                    {!person.mine && (
                      <SocialAction disabled={busy} action={() => act(person.following ? "unfollow" : "follow", person.id)} pendingLabel={person.following ? "Unfollowing…" : "Following…"}>
                        {person.following ? "Unfollow" : person.followsYou ? "Follow back" : "Follow"}
                      </SocialAction>
                    )}
                    {person.invite==="allowed" && <button disabled={busy} onClick={()=>act("ask_chat",person.id)}>Request to message</button>}
                    {person.invite==="pending" && <button disabled={busy} onClick={()=>act("withdraw_chat",person.id)}>Withdraw message request</button>}
                    {person.chat && <SocialLink href={`?view=chat&id=${person.id}`}>Message →</SocialLink>}
                  </div>
                  <p>{person.bio}</p>
                  {person.barberId && (
                    <SocialLink
                      className={styles.line}
                      href={`/booking/new?barberId=${encodeURIComponent(person.barberId)}`}
                    >
                      Book with {person.name} →
                    </SocialLink>
                  )}
                  {person.shops.map((s, i) => (
                    <SocialLink
                      key={i}
                      className={styles.line}
                      href={`/dashboard/client/search?type=shops&q=${encodeURIComponent(s.name)}`}
                    >
                      {s.name} · {s.city} →
                    </SocialLink>
                  ))}
                  {!person.mine&&<Report kind="member" id={person.id} act={act}/>}
                  {!person.mine && <button onClick={() => act("block", person.id)}>Block member</button>}
                </>
              ))}
            {view === "inbox" && (
              <>
                <h1>Messages</h1>
                <SocialLink className={styles.line} href="/dashboard/client/messages">
                  Bookings, shops and support →
                </SocialLink>
                {!!data?.invites?.length && <section aria-label="Message requests">
                  <h2>Message requests</h2>
                  <p>Accepting follows this person back and lets you message each other.</p>
                  {data.invites.map(c=><article key={c.id}>
                    <SocialLink href={`?view=member&id=${c.id}`}>@{c.name}</SocialLink>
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
                  <SocialLink key={c.id} className={styles.line} href={`?view=chat&id=${c.id}`}>
                    {c.name} {c.unread ? c.unread + " new" : "→"}
                  </SocialLink>
                ))}
                <SocialLink className={styles.line} href="/dashboard/client?view=followers">
                  View followers →
                </SocialLink>
                <SocialLink className={styles.line} href="/dashboard/client?view=settings">
                  Message preferences →
                </SocialLink>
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
                <SocialLink href="/dashboard/client?view=inbox">← Messages</SocialLink>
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
                          {m.shared ? (m.link ? <SocialLink className={styles.line} href={`?view=post&id=${m.link}`}>View shared post →</SocialLink> : <p>Shared post unavailable</p>) : <p>{m.body}</p>}
                        </article>
                      ))}
                    </div>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const f = e.currentTarget;
                        if (messageLock.current) return;
                        messageLock.current = true;
                        setMessagePending(true);
                        try {
                          if (await act("message", person.id, String(new FormData(f).get("text")))) f.reset();
                        } finally { messageLock.current = false; setMessagePending(false); }
                      }}
                    >
                      <input
                        name="text"
                        readOnly={messagePending}
                        required
                        maxLength={1500}
                        aria-label="Message"
                        placeholder="Message…"
                      />
                      <button disabled={busy || messagePending} aria-busy={messagePending || undefined}>{messagePending ? "Sending…" : "Send"}</button>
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
                <Form action={root} className={styles.searchForm}>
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
                  <button className={styles.searchButton} aria-label="Search"><Search size={20} aria-hidden="true" /><span>Search</span></button>
                </Form>
                <div className={styles.row}>
                  <SocialLink href="/dashboard/client?view=clips">Clips</SocialLink>
                  <SocialLink href="/dashboard/client?view=groups">Communities</SocialLink>
                  <SocialLink href="/booking/new">Book a cut</SocialLink>
                  <SocialLink href="/dashboard/client/store">Shop products</SocialLink>
                </div>
                <SocialLink
                  className={styles.line}
                  href={`/dashboard/client/search?q=${encodeURIComponent(query)}`}
                >
                  Find barbers and shops →
                </SocialLink>
                <SearchTools key={person?.id??""} viewer={person?.id??""} term={term} filter={filter} onFilter={onFilter}/>
                {filter==="People" && !data?.people?.length && <p>No matching people yet.</p>}
                {!term && <Suggestions people={data?.suggested} busy={busy} act={act} />}
                {filter!=="Posts" && data?.people?.map((c) => (
                  <SocialLink className={styles.line} key={c.id} href={`?view=member&id=${c.id}`}>
                    @{c.name} →
                  </SocialLink>
                ))}
                <div className={styles.row}>
                  {suggestions.slice(0, 6).map((tag) => (
                    <SocialLink className={styles.topic} key={tag} href={topicLink(tag)}>
                      #{tag}
                    </SocialLink>
                  ))}
                </div>
              </>
            )}
            {(view === "create" || view === "story") && (
              <>
                <h1>Create</h1>
                {available&&owner&&<section>
                  <p>One draft saved on this device</p>
                  <button disabled={busy||preparing} onClick={()=>{
                    if (publishing.current) return;
                    restore(available);write(available.caption);format(available.story?"story":"post");
                    publishToken.current=available.token;offer(undefined);retryUpload(false);
                  }}>Restore saved draft</button>
                  <button disabled={busy||preparing} onClick={async()=>{
                    if (publishing.current) return;
                    try{await forgetDraft(owner);offer(undefined);}catch{warn("Could not remove this draft.");}
                  }}>Discard saved draft</button>
                </section>}
                <form aria-busy={!formsReady || busy || preparing}
                  onChange={()=>{if(!publishing.current){publishToken.current="";retryUpload(false);}}}
                  className={styles.composer}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!formsReady || publishing.current || busy || reconcileRequired) return;
                    const f = new FormData(e.currentTarget);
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
                  <fieldset className={styles.composerFields} disabled={!formsReady || busy || preparing}>
                  <div className={styles.composeHeader}>
                    <Portrait src={person?.avatar} name={name} size={42} />
                    <div><strong>{name}</strong><small>{data?.locked ? "Approved followers" : "Your account’s audience"}</small></div>
                    {view === "story" ? <strong>Story · 24 hours</strong> : (
                      <select value={compose} aria-label="Publish as" onChange={(e) => { if (!publishing.current) format(e.target.value); }}>
                        <option value="post">Post</option>
                        <option value="story">Story · 24 hours</option>
                      </select>
                    )}
                  </div>
                  <textarea
                    name="body"
                    required
                    value={caption}
                    onChange={(e) => { if (!publishing.current) write(e.target.value); }}
                    maxLength={2200}
                    placeholder={formsReady ? "Share something with the culture…" : "Preparing your editor…"}
                    aria-label="Caption"
                  />
                  <MediaPreview key={restored?.token??"fresh"} draft={restored} onEdit={()=>{if(!publishing.current)publishToken.current="";}} story={view==="story"||compose==="story"} />
                  <button className={styles.cta} disabled={busy || preparing || !data || reconcileRequired}>
                    {busy||preparing ? "Publishing…" : reconcileRequired ? "Verify before retry" : failedUpload?"Retry publish":"Publish"}
                  </button>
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
                  </fieldset>
                  {failedUpload&&!reconcileRequired&&<p role="status">Check your connection and retry without changing your post. A repeat request won’t publish it twice.</p>}

                </form>
              </>
            )}
            {view === "profile" && (
              <>
                <div className={styles.profileIdentity}>
                  <Portrait src={person?.avatar} name={name} size={88} />
                  <div><h1>{name}</h1><PhotoEditor hasPhoto={!!person?.avatar} /></div>
                </div>
                <small>User Account</small>
                {data?.username !== undefined && <ChooseUsername key={data.username} current={data.username} />}
                <p>{person?.bio}</p>
                <div className={styles.row}>
                  <SocialLink href="/dashboard/client?view=edit">Edit bio</SocialLink>
                  <SocialLink href="/dashboard/client?view=followers">Followers</SocialLink>
                  <SocialLink href="/dashboard/client?view=connections">Following</SocialLink>
                </div>
                <div className={styles.row}>
                  {shortcuts}
                  <SocialLink href="/dashboard/client?view=settings">Settings →</SocialLink>
                </div>
                <SocialLink className={styles.line} href="/dashboard/client?view=studio">
                  Creator Studio →
                </SocialLink>
                <SocialLink className={styles.line} href="/dashboard/client?view=groups">
                  Communities →
                </SocialLink>
                <SocialLink className={styles.line} href="/dashboard/client?view=activity">
                  Activity →
                </SocialLink>
                <SocialLink className={styles.line} href="/dashboard/client?view=saved">
                  Saved posts →
                </SocialLink>
                <SocialLink className={styles.line} href="/dashboard/client/profile">
                  Account details →
                </SocialLink>
                <SocialLink className={styles.line} href="/dashboard/client?view=archive">Archived posts →</SocialLink>
                <h2>My posts</h2>
              </>
            )}
            {view === "settings" && (
              <>
                <h1>Settings</h1>
                <SocialLink className={styles.line} href="/dashboard/client?view=profile">Back to profile</SocialLink>
                {data&&<SafetyCenter act={act} data={data}/>} 
                {data&&<SocialPrivacy act={act} data={data} busy={busy}/>} 
                <SocialLink className={styles.line} href="/dashboard/client?view=access">
                  Professional Access →
                </SocialLink>
                <SocialLink className={styles.line} href="/dashboard/account/privacy">
                  Privacy, data and account deletion →
                </SocialLink>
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
                {alerts > 0 && <SocialAction disabled={busy} action={() => act("clear_alerts")} pendingLabel="Marking as read…">Mark all as read</SocialAction>}
                {!data?.events.length && <p>No new likes, replies or mentions.</p>}
                {data?.events.map((e, i) => (
                  <SocialLink className={styles.line} key={i} href={`?view=post&id=${e.id}`}>
                    {e.name} {e.kind === "mention" ? "mentioned you in" : e.kind === "like" ? "liked" : "replied to"} “{e.preview}”
                  </SocialLink>
                ))}
                {view === "activity" && (
                  <>
                    <SocialLink className={styles.line} href="/dashboard/client?view=followers">Followers →</SocialLink>
                    <SocialLink className={styles.line} href="/dashboard/client?view=settings">Follow requests · {data?.followQueue?.filter(c=>c.incoming).length??0}</SocialLink>
                    <SocialLink className={styles.line} href="/dashboard/client?view=saved">Saved posts →</SocialLink>
                    <details>
                      <summary>Bookings and account activity</summary>
                      <SocialLink className={styles.line} href="/dashboard/client/store">
                        Orders →
                      </SocialLink>
                      <SocialLink className={styles.line} href="/dashboard/client/activity">
                        My appointments →
                      </SocialLink>
                      <SocialLink className={styles.line} href="/dashboard/client?view=access">
                        Application status →
                      </SocialLink>
                    </details>
                  </>
                )}
              </>
            )}
            {view === "home" && !welcome && !feed.length && <HomeSuggestions viewerId={viewerId} busy={busy} act={act} onDenied={clearPrivateView} />}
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
                    priorityPhoto={post.id === leadPhoto}
                    formsReady={formsReady}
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
                  {page > 0 && <SocialLink href={pageUrl(page - 1)}>← Newer</SocialLink>}
                  {failed && <span role="alert">Could not load more posts.</span>}
                  {more && (
                    <button ref={sentinel} disabled={busy || loading} onClick={() => pending(true)}>
                      {loading ? "Loading posts…" : failed ? "Retry loading posts" : "Load more posts"}
                    </button>
                  )}
                  {canContinue && viewerId && (
                    <FeedPager
                      key={JSON.stringify([viewerId, view, term, nextIndex, prefix])}
                      viewer={viewerId} view={view} term={term} page={nextIndex} prefix={prefix}
                      busy={busy || denied || reconcileRequired}
                      accept={acceptChunk} denied={clearPrivateView}
                    />
                  )}
                  {!windowed && !feedView &&
                    (view === "chat" ? data.messages?.length === 50 : items.length === 30) && (
                      <SocialLink href={pageUrl(page + 1)}>Older →</SocialLink>
                    )}
                </div>
              )}
          </>
        )}
      </main>
      <SocialNavigation active={activeTab} />
    </div>
    </LimitSocialPrefetch.Provider>
    </PhotoViewer.Provider>
  );
}
