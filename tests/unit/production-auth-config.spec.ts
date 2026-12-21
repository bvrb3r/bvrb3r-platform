import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("production auth configuration", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_AUTH_MODE", undefined);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "synthetic-test-only");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ["NEXT_PUBLIC_AUTH_MODE", "demo"],
    ["NEXT_PUBLIC_AUTH_MODE", "other"],
    ["NEXT_PUBLIC_SUPABASE_URL", undefined],
    ["NEXT_PUBLIC_SUPABASE_ANON_KEY", " "]
  ])("blocks unsafe %s settings", async (key, value) => {
    vi.stubEnv(key, value);
    await expect(import("../../next.config")).rejects.toThrow("Production requires Supabase");
  });

  it("allows configured Supabase", async () => {
    await expect(import("../../next.config")).resolves.toHaveProperty("default");
  });

  it("also protects explicit production builds outside Vercel", async () => {
    vi.stubEnv("VERCEL_ENV", undefined);
    vi.stubEnv("BVRB3R_REQUIRE_PRODUCTION_TRUTH", "true");
    vi.stubEnv("NEXT_PUBLIC_AUTH_MODE", "demo");
    await expect(import("../../next.config")).rejects.toThrow("Production requires Supabase");
  });
});
