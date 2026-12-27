import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { stagingRead } from "@/lib/auth/staging-inputs";
import { DashboardReadUnavailable, withDashboardRecovery } from "@/lib/community/dashboard-recovery";
import { DashboardRetry } from "@/components/client-experience/dashboard-retry";
import { ReadQueueError } from "@/lib/community/read-queue.mjs";
import Layout from "@/app/(platform)/dashboard/client/layout";
import Dashboard from "@/app/(platform)/dashboard/client/page";
import Platform from "@/app/(platform)/layout";

const mock = vi.hoisted(() => ({ rpc: vi.fn(), auth: vi.fn(), get: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => ({ get: mock.get }), cookies: async () => ({}) }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc: mock.rpc }) }));
vi.mock("@/lib/auth/guards", () => ({ getAuthorizedUser: mock.auth }));
vi.mock("@/lib/auth/session", () => ({ verifiedPreviewSubject: async () => null, getCurrentUserFromServer: mock.auth }));
vi.mock("@/lib/community/server", () => ({ community: vi.fn(), ageStatus: vi.fn() }));
vi.mock("@/components/client-experience/client-community", () => ({ ClientCommunity: vi.fn() }));
vi.mock("@/components/client-experience/age-check", () => ({ AgeCheck: vi.fn() }));
vi.mock("@/lib/billing/pr34-service", () => ({ assertPr34BillingRiskAction: vi.fn() }));
const actor = "d144fd13-cbe9-4266-9671-dfd040dfc7a4";
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_GIT_COMMIT_REF", "staging/client-first-20261221");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://xtgothygxfdiifolfxwa.supabase.co");
  mock.get.mockReturnValue("activity");
});
afterEach(() => vi.unstubAllEnvs());
describe("protected preview read recovery", () => {
  it.each([new ReadQueueError("full"), Object.assign(new Error(), {name: "TimeoutError"}),
    Object.assign(new Error(), {name: "AbortError"})])("handles a transient read failure once", async error => {
    mock.rpc.mockReturnValue({ abortSignal: async () => { throw error; } });
    const result = await withDashboardRecovery(stagingRead(actor));
    expect(result).toBeInstanceOf(DashboardReadUnavailable);
    expect(mock.rpc).toHaveBeenCalledTimes(1);
  });
  it("never retries a failed bundle automatically and permits a fresh verified read", async () => {
    mock.rpc.mockReturnValueOnce({ abortSignal: async () => ({ error: {message: "internal detail"} }) });
    const failed = await withDashboardRecovery(stagingRead(actor));
    expect(failed).toBeInstanceOf(DashboardReadUnavailable);
    expect(mock.rpc).toHaveBeenCalledTimes(1);
    mock.rpc.mockReturnValueOnce({ abortSignal: async () => ({data: null}) });
    await expect(withDashboardRecovery(stagingRead(actor))).resolves.toBeNull();
    expect(mock.rpc).toHaveBeenCalledTimes(2);
  });
  it.each(["platform","layout","page"])("hides all private content at %s", async layer => {
    mock.auth.mockRejectedValue(new DashboardReadUnavailable("activity", "lookup"));
    const children="PRIVATE CONTENT";
    const page = layer === "platform" ? await Platform({children}) : layer === "layout"
      ? await Layout({children}) : await Dashboard({searchParams: Promise.resolve({view:"activity"})});
    const html = renderToStaticMarkup(page);
    expect(html).toContain('role="alert"');
    expect(html).toContain('method="get"');
    expect(html).toContain('value="activity"');
    expect(html).not.toMatch(/PRIVATE CONTENT|lookup|internal detail|refresh|script/i);
  });
  it("does not catch denials, role redirects or identity errors", async () => {
    const bad = new Error("Unexpected staging subject");
    await expect(withDashboardRecovery(Promise.reject(bad))).rejects.toBe(bad);
    const redirect = Object.assign(new Error("redirect"), { digest: "NEXT_REDIRECT" });
    mock.auth.mockRejectedValue(redirect);
    await expect(Layout({children:"hidden"})).rejects.toBe(redirect);
  });
  it("does not change exceptions outside isolated staging", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const error = new DashboardReadUnavailable("activity","busy");
    await expect(withDashboardRecovery(Promise.reject(error))).rejects.toBe(error);
  });
  it("keeps healthy checks unchanged and exposes a manual safe GET only", async () => {
    mock.auth.mockResolvedValue({ id: actor });
    await expect(Layout({children:"ok"})).resolves.toBe("ok");
    const html = renderToStaticMarkup(<DashboardRetry view="home"/>);
    expect(html).toContain('action="/dashboard/client"');
    expect(html).not.toContain(actor);
  });
});
