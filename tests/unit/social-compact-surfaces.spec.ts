import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scopeFor, type Community } from "@/lib/community/model";

const db = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), bucket: { createSignedUrls: vi.fn() } }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc: db.rpc, from: db.from, storage: { from: () => db.bucket } }) }));
vi.mock("@/lib/config/runtime", () => ({ isDemoMode: () => false }));
vi.mock("@/lib/community/photo", () => ({ preparePhoto: vi.fn() }));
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
