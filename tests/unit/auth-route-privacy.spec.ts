import { describe, expect, it, vi } from "vitest";
import {
  createAuthRouteContext,
  logAuthRoute,
  readAuthJsonBody,
  toAuthErrorResponse,
} from "@/app/api/auth/_shared";

describe("Contact verification privacy", () => {
  it("logs request correlation without contact data, secrets or provider diagnostics", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const ctx = createAuthRouteContext("/api/auth/contact");
      const body = { email: "private@example.invalid", code: "123456", phone: "+18135550190" };
      const request = new Request("https://example.invalid", {
        method: "POST",
        body: JSON.stringify(body),
      });
      expect(await readAuthJsonBody(request, ctx)).toEqual(body);
      logAuthRoute(ctx, "route_response", { status: 200, responseBody: body });
      const response = toAuthErrorResponse({ message: "phone error " + body.phone, details: body }, ctx);
      const record = JSON.stringify([await response.json(), log.mock.calls]);
      expect(record).toContain(ctx.requestId);
      expect(record).toContain("route_failed");
      for (const value of Object.values(body)) expect(record).not.toContain(value);
    } finally {
      log.mockRestore();
    }
  });
  it("preserves useful validation and throttling responses", () => {
    expect(toAuthErrorResponse(Error("That verification code is not valid.")).status).toBe(400);
    expect(
      toAuthErrorResponse(Error("Too many requests. Please wait before trying again.")).status,
    ).toBe(429);
  });
});
