import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";

const { createServerClientMock, getUserMock } = vi.hoisted(() => ({
  createServerClientMock: vi.fn(),
  getUserMock: vi.fn()
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: createServerClientMock
}));

import { config, middleware } from "@/middleware";

describe("phase 0 auth middleware", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.NEXT_PUBLIC_AUTH_MODE = "supabase";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    createServerClientMock.mockReset();
    getUserMock.mockReset();
    createServerClientMock.mockReturnValue({
      auth: {
        getUser: getUserMock
      }
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("redirects unauthenticated private route access to login", async () => {
    getUserMock.mockResolvedValue({ data: { user: null }, error: null });

    const response = await middleware(new NextRequest("https://bvrb3r.app/dashboard/client"));

    expect(response.headers.get("location")).toBe("https://bvrb3r.app/login?redirect=%2Fdashboard%2Fclient");
  });

  it("keeps preview protected-route redirects on the preview origin", async () => {
    getUserMock.mockResolvedValue({ data: { user: null }, error: null });

    const response = await middleware(new NextRequest("https://bvrb3r-preview.vercel.app/dashboard/barber"));

    expect(response.headers.get("location")).toBe("https://bvrb3r-preview.vercel.app/login?redirect=%2Fdashboard%2Fbarber");
  });

  it("allows authenticated private route access through to server-side role guards", async () => {
    getUserMock.mockResolvedValue({
      data: {
        user: {
          id: "auth-user-1"
        }
      },
      error: null
    });

    const response = await middleware(new NextRequest("https://bvrb3r.app/dashboard/client"));

    expect(response.headers.get("location")).toBeNull();
  });

  it("keeps the hidden architect surface in the protected matcher set", () => {
    expect(config.matcher).toContain("/architect/:path*");
    expect(config.matcher).toContain("/dashboard/:path*");
    expect(config.matcher).toContain("/verify-contact/:path*");
  });

  it("protects the private queue root without intercepting public token status URLs", () => {
    expect(unstable_doesMiddlewareMatch({
      config,
      nextConfig: {},
      url: "https://bvrb3r.app/queue"
    })).toBe(true);
    expect(unstable_doesMiddlewareMatch({
      config,
      nextConfig: {},
      url: "https://bvrb3r.app/queue/public-capability-token"
    })).toBe(false);
  });

  it("protects exact owner aliases while preserving public shop profile slugs", () => {
    expect(unstable_doesMiddlewareMatch({
      config,
      nextConfig: {},
      url: "https://bvrb3r.app/shop/home"
    })).toBe(true);
    expect(unstable_doesMiddlewareMatch({
      config,
      nextConfig: {},
      url: "https://bvrb3r.app/shop/phillips-barbershop"
    })).toBe(false);
    expect(unstable_doesMiddlewareMatch({
      config,
      nextConfig: {},
      url: "https://bvrb3r.app/pro/rent"
    })).toBe(true);
  });

  it("keeps client activity private while leaving guest home and search public", () => {
    expect(unstable_doesMiddlewareMatch({
      config,
      nextConfig: {},
      url: "https://bvrb3r.app/activity"
    })).toBe(true);
    for (const url of ["https://bvrb3r.app/home", "https://bvrb3r.app/search?q=fade"]) {
      expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(false);
    }
  });

  describe("staging dashboard token verification", () => {
    const issuer = "https://xtgothygxfdiifolfxwa.supabase.co";
    const base = "https://preview.vercel.app/dashboard/client";
    const claims = { sub: "test-user", iss: issuer + "/auth/v1", role: "authenticated" };
    const getClaims = vi.fn();
    beforeEach(() => {
      process.env.VERCEL_ENV = "preview";
      process.env.VERCEL_GIT_COMMIT_REF = "staging/client-first-20261221";
      process.env.NEXT_PUBLIC_SUPABASE_URL = issuer;
      getClaims.mockReset().mockResolvedValue({ data: { claims }, error: null });
      getUserMock.mockResolvedValue({ data: { user: { id: claims.sub } }, error: null });
      createServerClientMock.mockReturnValue({ auth: { getClaims, getUser: getUserMock } });
    });
    it.each(["home","discover","activity","profile","notifications","create","inbox"])(
      "verifies %s at the edge without a redundant user lookup", async view => {
        const response = await middleware(new NextRequest(base + "?view=" + view, {
          headers: { "x-bvrb3r-dashboard-view": "stale" }
        }));
        expect(getClaims).toHaveBeenCalledOnce();
        expect(getUserMock).not.toHaveBeenCalled();
        expect(response.headers.get("location")).toBeNull();
        expect(response.headers.get("x-middleware-request-x-bvrb3r-dashboard-view")).toBe(view);
        expect([...response.headers.values()].join(" ")).not.toContain(claims.sub);
      });
    it.each(["expired","no data","no subject","wrong issuer","role"])("denies %s", async kind => {
      const invalid = { ...claims, ...(kind === "no subject" && {sub: ""}),
        ...(kind === "wrong issuer" && {iss:"https://other.invalid"}),
        ...(kind === "role" && {role:"anon"}) };
      getClaims.mockResolvedValue({ data: kind === "no data" ? null : {claims:invalid},
        error: kind === "expired" ? Error("expired") : null });
      const response = await middleware(new NextRequest(base));
      expect(response.headers.get("location")).toContain("/login?");
      expect(getUserMock).not.toHaveBeenCalled();
    });
    it("forwards refreshed cookies only to the active request and its response", async () => {
      createServerClientMock.mockImplementationOnce((_url,_key,config) => ({
        auth:{getClaims:async()=>{
          config.cookies.setAll([{name:"test-cookie",value:"renewed",options:{path:"/"}}]);
          return {data:{claims},error:null};
        }}
      }));
      const response = await middleware(new NextRequest(base, {headers:{cookie:"test-cookie=old"}}));
      expect(response.headers.get("x-middleware-request-cookie")).toContain("test-cookie=renewed");
      expect(response.cookies.get("test-cookie")?.value).toBe("renewed");
    });
    it.each(["production","other project","branch","post","search","role","action","prefetch"])(
      "keeps the existing server check on %s",async mode=>{
        if(mode==="production") process.env.VERCEL_ENV="production";
        if(mode==="other project") process.env.NEXT_PUBLIC_SUPABASE_URL="https://other.invalid";
        if(mode==="branch") process.env.VERCEL_GIT_COMMIT_REF="other";
        const url=mode==="role"?base+"/book":mode==="search"?base+"?q=one":base;
        const headers = new Headers();
        if (mode==="action") headers.set("next-action","one");
        if (mode==="prefetch") headers.set("next-router-prefetch","1");
        await middleware(new NextRequest(url,{method:mode==="post"?"POST":"GET",headers}));
        expect(getClaims).not.toHaveBeenCalled();
        expect(getUserMock).toHaveBeenCalledOnce();
      });
  });
});
