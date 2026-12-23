import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ session: vi.fn(), community: vi.fn(), age: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUserFromServer: auth.session }));
vi.mock("@/lib/community/server", () => ({ community: auth.community, ageStatus: auth.age }));
import { POST } from "@/app/api/community/route";

const actor = "a1d23000-0000-4000-8000-000000000001";
const other = "a1d23000-0000-4000-8000-000000000002";
const origin = "https://staging.example.test";
function request(viewer?: string, requestOrigin = origin, operation = "like", view = "home") {
  const body = new URLSearchParams();
  body.set("op", operation); body.set("target", other); body.set("view", view);
  if (viewer !== undefined) body.set("viewer", viewer);
  return new Request(origin + "/api/community", { method: "POST", headers: { origin: requestOrigin, "content-type": "application/x-www-form-urlencoded" }, body: body.toString() });
}

describe("social session boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.session.mockResolvedValue({ authenticated: true, mode: "supabase", user: { id: actor, role: "client_user", accountStatus: "active" } });
    auth.age.mockResolvedValue("eligible");
    auth.community.mockResolvedValue({ posts: [] });
  });
  it("rejects a queued action from a different account after sign-in changes", async () => {
    expect((await POST(request(other))).status).toBe(403);
    expect(auth.community).not.toHaveBeenCalled();
  });
  it("also rejects stale read requests before returning private data", async () => {
    expect((await POST(request(other, origin, "read"))).status).toBe(403);
    expect(auth.community).not.toHaveBeenCalled();
  });
  it("accepts matching identity but uses the authenticated server actor", async () => {
    const result = await POST(request(actor));
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(auth.community.mock.calls[0].slice(0, 3)).toEqual([actor, "like", other]);
  });
  it("keeps the authorized home RPC scope while forwarding the actual screen for response projection", async () => {
    const result = await POST(request(actor, origin, "read", "notifications"));
    expect(result.status).toBe(200);
    expect(auth.community.mock.calls[0][5]).toEqual(expect.objectContaining({ surface: "home" }));
    expect(auth.community.mock.calls[0][9]).toBe("notifications");
  });
  it("rejects foreign origins without querying social data", async () => {
    expect((await POST(request(actor, "https://foreign.example.test"))).status).toBe(403);
    expect(auth.community).not.toHaveBeenCalled();
  });
  it("rejects signed-out sessions and ineligible identities", async () => {
    auth.session.mockResolvedValueOnce({ authenticated: false, mode: "supabase", user: {} });
    expect((await POST(request(actor))).status).toBe(403);
    auth.age.mockResolvedValueOnce("required");
    expect((await POST(request(actor))).status).toBe(403);
    expect(auth.community).not.toHaveBeenCalled();
  });
  it("distinguishes validation rejection from an uncertain committed operation", async () => {
    const invalid = await POST(request(actor, origin, "not-an-operation"));
    expect(invalid.status).toBe(400);
    expect(auth.community).not.toHaveBeenCalled();
    auth.community.mockRejectedValueOnce(new Error("response unavailable after operation"));
    const uncertain = await POST(request(actor));
    expect(uncertain.status).toBe(503);
    expect(uncertain.headers.get("cache-control")).toBe("private, no-store");
    expect(await uncertain.json()).toEqual({error:"Could not confirm the operation. Refresh to verify before retrying."});
  });
});
