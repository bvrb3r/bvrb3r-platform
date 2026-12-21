import { afterEach, expect, it, vi } from "vitest";
import schedules from "../../production-schedules.json";
import { GET as calendar } from "@/app/api/calendar-sync/scheduled/route";
import { GET as privacy } from "@/app/api/cron/account-privacy/route";

const workers = vi.hoisted(() => ({ calendar: vi.fn(), privacy: vi.fn() }));
vi.mock("@/lib/calendar-sync/worker", () => ({ processCalendarSyncSchedule: workers.calendar }));
vi.mock("@/lib/trust/account-privacy-worker", () => ({ runPr31AccountPrivacyWorker: workers.privacy }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  vi.resetModules();
});

it("keeps both production schedules and omits them in preview", async () => {
  vi.stubEnv("VERCEL_ENV", "production");
  expect((await import("../../vercel")).config).toEqual(schedules);
  expect(schedules.crons).toEqual([
    { path: "/api/cron/account-privacy", schedule: "0 * * * *" },
    { path: "/api/calendar-sync/scheduled", schedule: "* * * * *" }
  ]);
  vi.resetModules();
  vi.stubEnv("VERCEL_ENV", "preview");
  expect((await import("../../vercel")).config).toEqual({});
});

for (const [name, handler] of [["calendar", calendar], ["privacy", privacy]] as const) {
  it(name + " requires Bearer and recovers on the next authorized tick", async () => {
    const worker = workers[name];
    const tick = (authorization: string) => handler(new Request("https://example.invalid", {
      headers: { authorization }
    }));
    vi.stubEnv("CALENDAR_SYNC_CRON_SECRET", "");
    vi.stubEnv("CRON_SECRET", "");
    expect((await tick("Bearer fixture")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "fixture");
    expect((await tick("fixture")).status).toBe(401);
    expect(worker).not.toHaveBeenCalled();
    worker.mockRejectedValueOnce(new Error("private detail")).mockResolvedValueOnce({});
    const failed = await tick("Bearer fixture");
    expect(failed.status).toBe(500);
    expect(await failed.text()).not.toContain("private detail");
    expect((await tick("Bearer fixture")).status).toBe(200);
    expect(worker).toHaveBeenCalledTimes(2);
  });
}
