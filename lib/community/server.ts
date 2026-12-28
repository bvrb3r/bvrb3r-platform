import type { PreparedRead } from "@/lib/auth/staging-inputs";
import "server-only";
import { deliverDashboardPhoto, splitDashboardPhotos } from "./photo-hints";
import { batchSigning, isDashboardPreview, makeMediaResolver, type DashboardTiming, type PortraitRow } from "./dashboard-read";
import { after } from "next/server";
import {runWindowRead, runFeedRead} from "./read-queue.mjs";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isDemoMode } from "@/lib/config/runtime";
import { scopeFor,type Scope,type Community } from "./model";
import {preparePhoto,type PhotoOptions} from "./photo";

// Only immutable, currently authorized paths can be reused across renders.
const resolveMedia = makeMediaResolver(Date.now, 210000);
// Keep the two bounded pools independent. A portrait is only reusable after
// the current authorized result names its owner and exact immutable path.
const resolvePortraits = makeMediaResolver(Date.now, 210000);
// Back off repeated empty background checks for the same profile. Synchronous
// deletion, a nonempty queue and failed lookups always retain normal behavior.
const emptyCleanupUntil = new Map<string, number>();

export function isolatedDatabase(){
  if (isDemoMode() || process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"") !== "https://xtgothygxfdiifolfxwa.supabase.co") throw Error("Isolated staging required");
  const db=createSupabaseAdminClient();
  if(!db) throw Error("Community unavailable");
  return db;
}

export async function ageStatus(actor:string,date?:string):Promise<string>{
  const {data,error}=await isolatedDatabase().rpc("community_age_gate",{actor_id:actor,...(date?{birth_date:date}:{})});
  if(error || typeof data!=="string") throw Error("Age check unavailable");
  return data;
}

export class FeedChanged extends Error {}
export class FeedDenied extends Error {}

export async function community(actor:string, op="read", target:string|null=null, content="", attachments?:File|File[],scope:Scope=scopeFor("home"),options?:PhotoOptions,token?:string,descriptions:string[]=[],responseView?:string,timing?:DashboardTiming,feedPrefix?:string,prepared?:PreparedRead):Promise<Community> {
  if (prepared && (op !== "read" || target !== null || content || attachments || token ||
      prepared.subject !== actor || !timing || !isDashboardPreview() ||
      prepared.view !== responseView || scope.subject || scope.page_no || scope.term ||
      scope.surface !== scopeFor(prepared.view).surface ||
      (["home","discover"].includes(prepared.view) ? feedPrefix !== "" : feedPrefix !== undefined))) {
    throw Error("Dashboard read mismatch");
  }
  const db=isolatedDatabase();
  const bucket=db.storage.from("client-community");
  const files=attachments ? [attachments].flat() : [];
  const keys:string[]=[];
  const publishing=op==="post"||op==="story";
  if(files.length && (!publishing || files.length>(op==="story"?1:4) ||
    (files.length>1 && files.some(f=>f.type==="video/mp4")))) throw Error("Invalid selection");
  try {
    for(const file of files){
      if(file.size>10485760) throw Error("Invalid upload");
      const input=Buffer.from(await file.arrayBuffer());
      const video=file.type==="video/mp4";
      if(video && input.toString("ascii",4,8)!=="ftyp") throw Error("Invalid MP4");
      const bytes=video?input:await preparePhoto(input,options);
      const key=actor+"/"+crypto.randomUUID()+(video?".mp4":".webp");
      const upload=await bucket.upload(key,bytes,{contentType:video?"video/mp4":"image/webp"});
      if(upload.error) throw upload.error;
      keys.push(key);
    }
  }catch(error){
    if(keys.length)await bucket.remove(keys);
    throw error;
  }
  const media_key=publishing?JSON.stringify({keys,descriptions,token:token??crypto.randomUUID()}):null;
  // Apply backpressure only to reads. A write must never be replayed or timed out here.
  const preview = process.env.VERCEL_ENV==="preview" &&
    process.env.VERCEL_GIT_COMMIT_REF==="staging/client-first-20261221";
  // isolatedDatabase already requires the exact staging database. Only change the
  // read projection. All actions and non-matching views keep their normal scope.
  const compact = preview && op==="read" && (
    (scope.surface==="home" && ["activity","notifications","inbox"].includes(responseView??"")) ||
    (scope.surface==="create" && responseView==="create")
  );
  const surface = compact ? (responseView==="create" ? "composer_summary" : "social_summary") : scope.surface;
  // This path is explicit so actions, legacy pages and ordinary RPC reads stay unchanged.
  const windowed = feedPrefix !== undefined;
  if (windowed && (!timing || !isDashboardPreview() || op !== "read" || target !== null ||
    files.length || content || scope.subject || surface !== responseView ||
    !["home","discover"].includes(surface))) throw Error("Invalid feed window");
  const dashboard = windowed ? timing : timing && isDashboardPreview() && op==="read" && target===null
    && !files.length && !content && !scope.subject && !scope.page_no && !scope.term
    && ["home","discover","profile","composer_summary","social_summary"].includes(surface) ? timing : undefined;
  const queued = performance.now();
  const request = () => db.rpc("user_social_v3", {
    ...scope, surface, a:actor, op:windowed ? "feed_window" : dashboard ? "dashboard_read" : op,
    target_id:target, content:feedPrefix ?? content, media_key
  });
  const read = () => (windowed ? runWindowRead : runFeedRead)(async () => {
        const start = performance.now();
        if (dashboard) dashboard.queueMs = Math.round(start - queued);
        const response = await request().abortSignal(AbortSignal.timeout(8000));
        if (dashboard) dashboard.queryMs = Math.round(performance.now() - start);
        return response;
      });
  if (prepared && dashboard) {
    dashboard.queueMs = prepared.queueMs;
    dashboard.queryMs = prepared.queryMs;
    // The database round trip already ran inside guard time.
    dashboard.guardMs = Math.max(0, dashboard.guardMs - prepared.queueMs - prepared.queryMs);
  }
  // Enrichment mutates entries. Keep the request-scoped source untouched.
  const {data:raw,error} = prepared
    ? { data: structuredClone(prepared.payload) as {gate?: string; snapshot?: Community & { feedChanged?: boolean }; portraits?: PortraitRow[]; cleanupPending?: boolean}, error: null }
    : op === "read" ? await read() : await request();
  if (windowed && !error) {
    if (raw?.gate !== "eligible") throw new FeedDenied();
    if (raw.snapshot?.feedChanged === true) throw new FeedChanged();
    if (typeof raw.snapshot?.feedMore !== "boolean" || typeof raw.snapshot?.feedNext !== "boolean") {
      throw Error("Invalid feed response");
    }
  }
  if (dashboard && (error || raw?.gate !== "eligible" || !Array.isArray(raw?.portraits)
    || !Array.isArray(raw?.snapshot?.posts))) throw Error("Dashboard read unavailable");
  const data = dashboard ? raw.snapshot : raw;
  const portraits: PortraitRow[] | undefined = dashboard ? raw.portraits : undefined;
  if(error||!data||data.duplicate){
    if(keys.length && (data?.duplicate || error?.code==="P0001"))await bucket.remove(keys);
    if(data?.duplicate)return community(actor,"read",null,"",undefined,scope,undefined,undefined,[],responseView);
    throw Error("Community query failed");
  }
  const result = data as Community;
  // These three screens share the home RPC's notification and contact fields,
  // but never render the returned feed or suggestions. Avoid signing unused
  // private media and looking up feed authors. Keep the authorized RPC and
  // response shape intact and preserve the default for other callers and writes.
  if (compact || ((op === "read" || op === "clear_alerts") && scope.surface === "home"
    && (responseView === "activity" || responseView === "notifications" || responseView === "inbox"))) {
    return { ...result, posts: [], suggested: undefined };
  }
  // Only sign paths from the current authorized response. Never share URLs across viewers.
  const media = result.posts.filter(post => post.media);
  const keysToSign = [...new Set(media.flatMap(post => [post.media!, ...(post.photos ?? [])]))];
  // Feed story chips use initials. The viewer object supplies a search key,
  // not a portrait, unless the viewer is also present as a visible author.
  const authors = new Set(result.posts.filter(post => !windowed || !post.story).map(post => post.author));
  if (!windowed && result.person) authors.add(result.person.id);
  if (scope.surface === "profile") authors.add(actor);
  if (!windowed || surface === "discover") {
    for (const candidate of result.suggested ?? []) authors.add(candidate.id);
  }

  const photoView = prepared?.view === "home" || prepared?.view === "discover" || prepared?.view === "profile"
    ? prepared.view : undefined;
  const hints = photoView && dashboard ? prepared?.photoHints : undefined;
  const issueDashboard = batchSigning(async paths => {
    const signed = await bucket.createSignedUrls(paths, 300);
    return signed.error ? [] : signed.data ?? [];
  });

  async function profiles() {
    if (!authors.size) return;
    const rows = portraits?.filter(row => authors.has(row.id)) ?? (await db.from("profiles")
      .select("id,profile_photo_url,public_username").in("id", [...authors])).data;
    const owner = scope.surface === "profile" ? actor : scope.surface === "member" ? result.person?.id : null;
    if (owner) result.username = rows?.find(row => row.id === owner)?.public_username ?? null;
    const photos = new Map<string,string>();
    const paths: string[] = [];
    for (const row of rows ?? []) {
      const url = row.profile_photo_url ?? "";
      if (/^\/qa-portraits\/[a-z0-9_]+_qa\.png$/.test(url)) photos.set(row.id, url);
      if (url.startsWith(row.id + "/avatar-") && /^[a-f0-9-]+\/avatar-[a-f0-9-]+\.webp$/.test(url)) paths.push(url);
    }
    if (paths.length && dashboard) {
      const started = performance.now();
      const stats = { requested: 0, reused: 0 };
      const { links: urls, remaining } = splitDashboardPhotos(actor, paths, hints, photoView);
      const signed = await deliverDashboardPhoto(actor, photoView, remaining,
        resolvePortraits(actor, remaining, issueDashboard, stats), task => after(task));
      for (const [key, url] of signed) urls.set(key, url);
      for (const [path, url] of urls) photos.set(path.split("/")[0], url);
      dashboard.portraitMs = Math.round(performance.now() - started);
      dashboard.portraitsRequested = stats.requested;
      dashboard.portraitsReused = stats.reused;
      dashboard.portraitsMissing = paths.length - urls.size;
    } else if (paths.length) {
      const signed = await bucket.createSignedUrls(paths, 300);
      for (const item of signed.data ?? []) {
        if (item.path && item.signedUrl) photos.set(item.path.split("/")[0],item.signedUrl);
      }
    }
    for (const candidate of result.suggested ?? []) candidate.avatar = photos.get(candidate.id);
    if (result.person) result.person.avatar = photos.get(result.person.id);
    for (const post of result.posts) post.avatar = photos.get(post.author);
  }

  async function signMedia() {
    if (!keysToSign.length) return;
    const { links: urls, remaining } = splitDashboardPhotos(actor, keysToSign, hints, photoView);
    const signing = resolveMedia(actor, remaining, async paths => {
      if (!dashboard) return (await bucket.createSignedUrls(paths, 300)).data ?? [];
      const signed = await issueDashboard(paths);
      if (signed.length !== paths.length || signed.some(item => !item.signedUrl || !item.path)) {
        throw Error("Media unavailable");
      }
      return signed;
    }, dashboard);
    const issued = await deliverDashboardPhoto(actor, photoView, remaining, signing, task => after(task));
    for (const [key, url] of issued) urls.set(key, url);
    if (dashboard && urls.size !== keysToSign.length) throw Error("Media unavailable");
    for (const post of media) {
      post.photos = (post.photos ?? []).map(key => urls.get(key) ?? "").filter(Boolean);
      post.video = post.media!.endsWith(".mp4");
      post.media = urls.get(post.media!) ?? null;
    }
  }

  async function loadInsights() {
    if (scope.surface !== "studio") return;
    const stats = await db.rpc("creator_insights_v1", {a:actor});
    if (!stats.error) result.insights = stats.data;
  }

  async function cleanup() {
    if (op !== "delete" && scope.surface !== "profile") return;
    const deferEmpty = op === "read" && dashboard && isDashboardPreview();
    if (deferEmpty && (emptyCleanupUntil.get(actor) ?? 0) > Date.now()) return;
    emptyCleanupUntil.delete(actor);
    // Cleanup failure must not turn a committed deletion into a failed post action.
    try{
      const pending=await db.rpc("social_media_cleanup",{actor_id:actor});
      if (deferEmpty && !pending.error && Array.isArray(pending.data) && pending.data.length === 0) {
        if (emptyCleanupUntil.size >= 128) emptyCleanupUntil.delete(emptyCleanupUntil.keys().next().value!);
        emptyCleanupUntil.set(actor, Date.now() + 45000);
      }
      const paths:string[]=Array.isArray(pending.data)?pending.data.filter((v:unknown)=>typeof v==="string"&&v.startsWith(actor+"/")):[];
      if(paths.length){
        const removed=await bucket.remove(paths);
        if(!removed.error)await db.rpc("social_media_cleanup",{actor_id:actor,removed:paths});
      }
    }catch{ /* The queue is retried on the next profile visit. */ }
  }

  // Keep deletion cleanup synchronous. A profile visit only retries queued work.
  const deferCleanup = preview && op==="read" && scope.surface==="profile";
  // Only a fresh, authorized dashboard response can report an empty queue.
  // Preserve the retry path for older RPCs, positive results and failed reads.
  if (deferCleanup && !(dashboard && raw?.cleanupPending === false)) after(cleanup);
  const mediaStart = performance.now();
  await Promise.all([profiles(),signMedia(),loadInsights(),deferCleanup ? undefined : cleanup()]);
  if (dashboard) dashboard.mediaMs = Math.round(performance.now() - mediaStart);
  return result;
}
