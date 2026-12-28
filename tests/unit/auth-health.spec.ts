import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { cookiesMock, isDemoModeMock, createSupabaseServerClientMock, authGetUserMock } = vi.hoisted(() => ({
  cookiesMock: vi.fn(),
  isDemoModeMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  authGetUserMock: vi.fn()
}));

vi.mock("next/headers", () => ({
  cookies: cookiesMock
}));

vi.mock("@/lib/config/runtime", () => ({
  isDemoMode: isDemoModeMock,
  runtimeConfig: {
    demoEmail: "owner@bvrb3r.demo"
  }
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: createSupabaseServerClientMock
}));

import { readSessionHealthFromServer } from "@/lib/auth/health";

describe("server session health", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", undefined);
    cookiesMock.mockReset();
    isDemoModeMock.mockReset();
    createSupabaseServerClientMock.mockReset();
    authGetUserMock.mockReset();
  });

  it("treats a local demo launcher selection as authenticated during development when the auth user is unavailable", async () => {
    isDemoModeMock.mockReturnValue(false);
    cookiesMock.mockResolvedValue({
      get: vi.fn(() => ({ value: "client%40bvrb3r.demo" }))
    });
    authGetUserMock.mockResolvedValue({ data: { user: null } });
    createSupabaseServerClientMock.mockResolvedValue({
      auth: {
        getUser: authGetUserMock
      }
    });

    const result = await readSessionHealthFromServer();

    expect(result.mode).toBe("supabase");
    expect(result.authenticated).toBe(true);
    expect(result.email).toBe("client@bvrb3r.demo");
    expect(result.role).toBe("client_user");
    expect(result.reason).toBe("authenticated");
  });

  it("reports missing_session only when neither supabase auth nor a selected demo session exists", async () => {
    isDemoModeMock.mockReturnValue(false);
    cookiesMock.mockResolvedValue({
      get: vi.fn(() => undefined)
    });
    authGetUserMock.mockResolvedValue({ data: { user: null } });
    createSupabaseServerClientMock.mockResolvedValue({
      auth: {
        getUser: authGetUserMock
      }
    });

    const result = await readSessionHealthFromServer();

    expect(result.mode).toBe("supabase");
    expect(result.authenticated).toBe(false);
    expect(result.reason).toBe("missing_session");
  });

  it("prefers the authenticated supabase user over the selected demo cookie", async () => {
    isDemoModeMock.mockReturnValue(false);
    cookiesMock.mockResolvedValue({
      get: vi.fn(() => ({ value: "owner%40bvrb3r.demo" }))
    });
    authGetUserMock.mockResolvedValue({ data: { user: { email: "wave@bvrb3r.demo" } } });
    createSupabaseServerClientMock.mockResolvedValue({
      auth: {
        getUser: authGetUserMock
      }
    });

    const result = await readSessionHealthFromServer();

    expect(result.mode).toBe("supabase");
    expect(result.authenticated).toBe(true);
    expect(result.email).toBe("wave@bvrb3r.demo");
    expect(result.role).toBe("manager");
    expect(result.reason).toBe("authenticated");
  });

  it.each([false, true])("requires a real hosted session even with a demo selection (provider error=%s)", async failed => {
    vi.stubEnv("VERCEL_ENV", "preview");
    try {
      isDemoModeMock.mockReturnValue(false);
      cookiesMock.mockResolvedValue({get: () => ({value: "client%40bvrb3r.demo"})});
      authGetUserMock.mockResolvedValue({
        data: {user: failed ? {email: "test@example.invalid"} : null},
        error: failed ? {message: "unconfirmed session"} : null
      });
      createSupabaseServerClientMock.mockResolvedValue({auth: {getUser: authGetUserMock}});
      const result = await readSessionHealthFromServer();
      expect(result).toMatchObject({mode: "supabase", authenticated: false, reason: "missing_session"});
      expect(result.email).toBeUndefined();
      expect(result.role).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
