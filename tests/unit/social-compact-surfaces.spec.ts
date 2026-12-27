import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scopeFor, type Community } from "@/lib/community/model";

const db = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), bucket: { createSignedUrls: vi.fn() } }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc: db.rpc, from: db.from, storage: { from: () => db.bucket } }) }));
vi.mock("@/lib/config/runtime", () => ({ isDemoMode: () => false }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/community/photo", () => ({ preparePhoto: vi.fn() }));
import { batchSigning, makeMediaResolver, startDashboardTiming } from "@/lib/community/dashboard-read";
import { community } from "@/lib/community/server";

const actor = "synthetic-member";
const badges = { barber: false, shop: false };
function fixture(): Community {
  return {
    badges, requests: {}, hidden: [], readThrough: "2026-12-22T00:00:00Z", unread: 2,
    contacts: [{ id: "other", name: "QA member" }],
    events: [{ id: "post", kind: "like", name: "QA member", preview: "test", created: "2026-12-23T00:00:00Z" }],
    followQueue: [{ id: "other", name: "QA member", incoming: true }],
    invites: [{ id: "invite", name: "QA invite" }],
    posts: [{ id: "post", author: "other", name: "QA member", body: "Private feed text", created: "2026-12-23", badges,
      mine: false, story: false, media: "other/image.webp", following: false, liked: false, likes: 0, saved: false, replies: [] }],
    suggested: [{ id: "suggested", name: "Suggested member", matches: false }],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  // Baseline fixtures cover non-target branches even inside a Vercel preview build.
  vi.stubEnv("VERCEL_ENV","preview");
  vi.stubEnv("VERCEL_GIT_COMMIT_REF","other/preview");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://xtgothygxfdiifolfxwa.supabase.co");
  db.rpc.mockImplementation(() => ({ abortSignal: () => Promise.resolve({ data: fixture(), error: null }), then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: fixture(), error: null }).then(resolve) }));
  db.from.mockReturnValue({ select: () => ({ in: async () => ({ data: [] }) }) });
  db.bucket.createSignedUrls.mockResolvedValue({ data: [{ path: "other/image.webp", signedUrl: "https://example.test/signed-image" }] });
});
afterEach(() => vi.unstubAllEnvs());

describe("social notifications, activity and inbox response projection", () => {
  it.each(["activity", "notifications", "inbox"])("avoids feed enrichment for %s and preserves screen data", async view => {
    const data = await community(actor, "read", null, "", undefined, scopeFor(view), undefined, undefined, [], view);
    expect(data.posts).toEqual([]);
    expect(data.suggested).toBeUndefined();
    expect(data.events).toEqual(fixture().events);
    expect(data.contacts).toEqual(fixture().contacts);
    expect(data.followQueue).toEqual(fixture().followQueue);
    expect(data.invites).toEqual(fixture().invites);
    expect(data.badges).toEqual(badges);
    expect(data.unread).toBe(2);
    expect(db.from).not.toHaveBeenCalled();
    expect(db.bucket.createSignedUrls).not.toHaveBeenCalled();
    expect(db.rpc).toHaveBeenCalledWith("user_social_v3", expect.objectContaining({ a: actor, op: "read", surface: "home" }));
  });
  it.each(["activity","notifications","inbox","create"])("projects only the requested read on the verified preview for %s",async view=>{
    vi.stubEnv("VERCEL_ENV","preview");
    vi.stubEnv("VERCEL_GIT_COMMIT_REF","staging/client-first-20261221");
    const data=await community(actor,"read",null,"",undefined,scopeFor(view),undefined,undefined,[],view);
    expect(db.rpc).toHaveBeenCalledWith("user_social_v3",expect.objectContaining({op:"read",surface:view==="create"?"composer_summary":"social_summary"}));
    expect(data.posts).toEqual([]);
    expect(data.events).toEqual(fixture().events);
    expect(data.contacts).toEqual(fixture().contacts);
    expect(db.from).not.toHaveBeenCalled();
    expect(db.bucket.createSignedUrls).not.toHaveBeenCalled();
  });
  it("preserves the full signed feed for Home and other default callers", async () => {
    const data = await community(actor, "read", null, "", undefined, scopeFor("home"), undefined, undefined, [], "home");
    expect(data.posts[0]?.media).toBe("https://example.test/signed-image");
    expect(data.suggested).toHaveLength(1);
    expect(db.from).toHaveBeenCalled();
    expect(db.bucket.createSignedUrls).toHaveBeenCalledWith(["other/image.webp"], 300);
  });
  it("does not change mutation execution or returned notification counters", async () => {
    vi.stubEnv("VERCEL_ENV","preview");
    vi.stubEnv("VERCEL_GIT_COMMIT_REF","staging/client-first-20261221");
    const data = await community(actor, "clear_alerts", null, "", undefined, scopeFor("notifications"), undefined, undefined, [], "notifications");
    expect(db.rpc).toHaveBeenCalledWith("user_social_v3", expect.objectContaining({ a: actor, op: "clear_alerts", surface: "home" }));
    expect(data.posts).toEqual([]);
    expect(data.readThrough).toBe(fixture().readThrough);
    expect(db.bucket.createSignedUrls).not.toHaveBeenCalled();
  });
});

describe("protected staging dashboard", () => {
  const enable = () => vi.stubEnv("VERCEL_GIT_COMMIT_REF","staging/client-first-20261221");
  const load = (view:string) => community(actor, "read", null, "", undefined, scopeFor(view),
    undefined, undefined, [], view, startDashboardTiming(0));
  const reply = (data:unknown) => db.rpc.mockImplementation(() => ({
    abortSignal:async () => ({ data, error:null }),
  }));
  it.each(["home","discover","profile","create","activity","notifications","inbox"])("reads %s with the embedded checks",async view=>{
    enable();
    reply({gate:"eligible",snapshot:fixture(),portraits:[]});
    const result=await load(view);
    expect(db.rpc).toHaveBeenCalledWith("user_social_v3",expect.objectContaining({op:"dashboard_read",a:actor}));
    expect(db.from).not.toHaveBeenCalled();
    expect(result).not.toHaveProperty("portraits");
    expect(result).not.toHaveProperty("gate");
    expect(result.events).toEqual(fixture().events);
  });
  it.each(["required","paused","underage","inactive",undefined])("rejects %s before signing",async gate=>{
    enable();
    reply({gate,snapshot:fixture(),portraits:[]});
    await expect(load("home")).rejects.toThrow();
    expect(db.bucket.createSignedUrls).not.toHaveBeenCalled();
  });
  it("only reuses a currently authorized portrait for the same viewer and path", async () => {
    enable();
    const id = "abcdef01-2345-6789-abcd-abcdef012345";
    const a = id + "/avatar-abcd.webp";
    const b = id + "/avatar-ef01.webp";
    const snapshot = fixture();
    snapshot.posts[0]!.author = id;
    snapshot.posts[0]!.media = null;
    const read = async (viewer: string, path: string | null) => {
      const timing = startDashboardTiming(0);
      reply({ gate: "eligible", snapshot: structuredClone(snapshot),
        portraits: [{ id, profile_photo_url: path, public_username: null }] });
      const data = await community(viewer, "read", null, "", undefined, scopeFor("home"),
        undefined, undefined, [], "home", timing);
      return { photo: data.posts[0]?.avatar, timing };
    };
    db.bucket.createSignedUrls.mockImplementation(async (paths: string[]) => ({
      data: paths.map(path => ({ path, signedUrl: "fixture-" + path })),
    }));
    const first = await read(actor, a);
    expect(first.photo).toBe("fixture-" + a);
    expect(first.timing.portraitsReused).toBe(0);
    expect((await read(actor, a)).timing.portraitsReused).toBe(1);
    expect((await read(actor, null)).photo).toBeUndefined();
    expect((await read(actor, "def/avatar-ffff.webp")).photo).toBeUndefined();
    expect((await read("another-viewer", a)).timing.portraitsReused).toBe(0);
    db.bucket.createSignedUrls.mockResolvedValueOnce({ data: [], error: { message: "temporarily unavailable" } });
    const miss = await read(actor, b);
    expect(miss.photo).toBeUndefined();
    expect(miss.timing.portraitsMissing).toBe(1);
    expect((await read(actor, b)).photo).toBe("fixture-" + b);
    expect(db.bucket.createSignedUrls).toHaveBeenCalledTimes(4);
  });
  it("does not share media across viewers or reuse revoked, expired or absent media",async ()=>{
    let clock=0;
    const resolve=makeMediaResolver(()=>clock);
    const issue=vi.fn(async (paths:string[])=>paths.map(path=>({path,signedUrl:"link-"+clock})));
    const t=startDashboardTiming(1);
    expect((await resolve("a",["asset"],issue,t)).get("asset")).toBe("link-0");
    clock=4000;
    expect((await resolve("a",["asset"],issue,t)).get("asset")).toBe("link-0");
    expect((await resolve("a",[],issue,t)).size).toBe(0);
    expect((await resolve("b",["asset"],issue,t)).get("asset")).toBe("link-4000");
    clock=45000;
    expect((await resolve("a",["asset"],issue,t)).get("asset")).toBe("link-45000");
    expect(issue).toHaveBeenCalledTimes(3);
    expect(t.reused).toBe(1);
    await resolve("a",["asset"],issue);
    expect(issue).toHaveBeenCalledTimes(4);
  });
});

describe("request-local signing", () => {
  it("batches misses, limits results to the requesting set and clears on completion", async () => {
    const issue = vi.fn(async (paths: string[]) => paths.map(path => ({ path, signedUrl:"fixture" })));
    const first = batchSigning(issue);
    const second = batchSigning(issue);
    const [a,b,c] = await Promise.all([first(["avatar"]),first(["post","avatar"]),second(["post"])]);
    expect(issue.mock.calls).toEqual([[["avatar","post"]],[["post"]]]);
    expect(a.map(x => x.path)).toEqual(["avatar"]);
    expect(b).toHaveLength(2);
    expect(c.map(x => x.path)).toEqual(["post"]);
    await first(["late"]);
    expect(issue.mock.calls[2]).toEqual([["late"]]);
  });
  it("starts a fresh batch after a rejected request",async () => {
    const issue = vi.fn().mockRejectedValueOnce(new Error("failure")).mockResolvedValueOnce([]);
    const sign = batchSigning(issue);
    await expect(sign(["a"])).rejects.toThrow("failure");
    expect(await sign(["b"])).toEqual([]);
    expect(issue.mock.calls[1]).toEqual([["b"]]);
  });
});

describe("three-post preview read contract",()=>{
  const loadSlice=(viewer:string, prefix="", op="read")=>community(viewer,op,null,"",undefined,scopeFor("discover"),
    undefined,undefined,[],"discover",startDashboardTiming(0),prefix);
  it("leaves other branches and actions outside this path",async()=>{
    await expect(loadSlice(actor)).rejects.toThrow("Invalid feed window");
    vi.stubEnv("VERCEL_GIT_COMMIT_REF","staging/client-first-20261221");
    await expect(loadSlice(actor,"","like")).rejects.toThrow("Invalid feed window");
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("limits simultaneous window reads while retaining the viewer and prefix",async()=>{
    vi.stubEnv("VERCEL_GIT_COMMIT_REF","staging/client-first-20261221");
    let active=0, peak=0;
    db.rpc.mockImplementation((_name,{a})=>({abortSignal:async()=>{
      peak=Math.max(++active,peak);
      await new Promise(resolve=>setTimeout(resolve,4)); active--;
      return {data:{gate:"eligible",portraits:[],snapshot:{...fixture(),posts:[],username:a,feedMore:false,feedNext:false}},error:null};
    }}));
    const users=["a","b","c","d","e","f","g"];
    const results=await Promise.all(users.map(id=>loadSlice(id,"prefix")));
    expect(peak).toBe(2);
    expect(results.map(x=>x.username)).toEqual(users);
    expect(db.rpc).toHaveBeenCalledTimes(7);
    for (const name of users) expect(db.rpc).toHaveBeenCalledWith("user_social_v3",
      expect.objectContaining({a:name,op:"feed_window",content:"prefix",surface:"discover"}));
  });
  it("fails closed when the window is missing or stale",async()=>{
    vi.stubEnv("VERCEL_GIT_COMMIT_REF","staging/client-first-20261221");
    db.rpc.mockImplementation(()=>({abortSignal:async()=>({data:{gate:"eligible",snapshot:{feedChanged:true},portraits:[]},error:null})}));
    await expect(loadSlice(actor)).rejects.toThrow();
    expect(db.rpc).toHaveBeenCalledOnce();
  });
});

describe("overlapping authorized sign requests", () => {
  it("joins only the matching viewer and subset, without leaking extra URLs",async()=>{
    const resolve=makeMediaResolver();
    const issue=vi.fn(async(paths:string[])=>paths.map(path=>({path,signedUrl:"url-"+path})));
    const timing=startDashboardTiming(0);
    const [a,b,c]=await Promise.all([
      resolve("one",["A","B"],issue,timing),
      resolve("one",["B","C"],issue,timing),
      resolve("two",["B"],issue,timing),
    ]);
    expect(issue.mock.calls.map(args=>args[0])).toEqual([["A","B"],["C"],["B"]]);
    expect([...a.keys()]).toEqual(["A","B"]);
    expect([...b.keys()].sort()).toEqual(["B","C"]);
    expect([...c.keys()]).toEqual(["B"]);
    expect(timing.reused).toBe(1);
  });
  it("clears rejected paths and retries without caching absent ones",async()=>{
    const resolve=makeMediaResolver();
    const timing=startDashboardTiming(0);
    const bad=vi.fn().mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce([]);
    await expect(resolve("one",["A"],bad,timing)).rejects.toThrow("offline");
    expect((await resolve("one",["A"],bad,timing)).size).toBe(0);
    expect(bad).toHaveBeenCalledTimes(2);
  });
  it("skips unrendered viewer portraits but keeps visible authors on a feed",async()=>{
    vi.stubEnv("VERCEL_GIT_COMMIT_REF","staging/client-first-20261221");
    const id="abcdef01-2345-6789-abcd-abcdef012345";
    const snapshot={...fixture(),feedNext:false,feedMore:false,person:{id}};
    snapshot.posts[0]!.media=null;
    db.rpc.mockImplementation(()=>({abortSignal:async()=>({data:{gate:"eligible",snapshot:structuredClone(snapshot),
      portraits:[{id,profile_photo_url:id+"/avatar-ffff.webp"}]}, error:null})}));
    const read=()=>community(id,"read",null,"",undefined,scopeFor("home"),undefined,undefined,[],"home",startDashboardTiming(0),"");
    await read();
    expect(db.bucket.createSignedUrls).not.toHaveBeenCalled();
    snapshot.posts[0]!.author=id;
    await read();
    expect(db.bucket.createSignedUrls).toHaveBeenCalledOnce();
  });
});
