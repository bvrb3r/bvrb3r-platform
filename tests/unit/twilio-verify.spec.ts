import { afterEach, describe, expect, it, vi } from "vitest";
import { checkVerification, startVerification } from "@/lib/auth/twilio-verify";

vi.mock("@/lib/config/runtime", () => ({
  runtimeConfig: { twilioVerifyApiKeySid: "test", twilioVerifyApiKeySecret: "test", twilioVerifyServiceSid: "VA" + "1".repeat(32) }
}));
const phone = "+18135550189";
const sid = "VE" + "2".repeat(32);

afterEach(() => { vi.unstubAllGlobals(); });

describe("Twilio Verify", () => {
  it("binds the check to the same challenge and phone", async () => {
    const send = vi.fn()
      .mockResolvedValueOnce(Response.json({ sid, to: phone, status: "pending" }))
      .mockResolvedValueOnce(Response.json({ sid, to: phone, status: "approved" }));
    vi.stubGlobal("fetch", send);
    expect(await startVerification(phone)).toBe(sid);
    expect(send.mock.calls[0][1].body.get("Channel")).toBe("sms");
    expect(await checkVerification(phone, sid, "123456")).toBe(true);
    expect(send.mock.calls[1][1].body.get("VerificationSid")).toBe(sid);
  });
  it.each([
    {sid, to:phone, status:"pending"},
    {sid, to:"+18135550111", status:"approved"},
    {sid:"VE" + "9".repeat(32), to:phone, status:"approved"}
  ])("rejects mismatched or pending responses", async response => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(response)));
    expect(await checkVerification(phone, sid, "123456")).toBe(false);
  });
  it("surfaces rate limits without echoing response details", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("private", {status:429})));
    await expect(startVerification(phone)).rejects.toThrow("Too many requests. Please wait before trying again.");
  });
});
