import { afterEach, describe, expect, it, vi } from "vitest";

describe("essential scheduled jobs", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each(["production", undefined])("preserves both schedules for %s", async (env) => {
    vi.stubEnv("VERCEL_ENV", env);
    const { config } = await import("../../vercel");
    expect(config).toMatchObject({ crons: expect.arrayContaining([
      { path: "/api/cron/account-privacy", schedule: "0 * * * *" },
      { path: "/api/calendar-sync/scheduled", schedule: "* * * * *" }
    ]) });
  });

  it("does not register background jobs on preview deployments", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const { config } = await import("../../vercel");
    expect(config).not.toHaveProperty("crons");
  });
});
