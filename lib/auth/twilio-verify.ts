import "server-only";
import { runtimeConfig } from "@/lib/config/runtime";

type Verification = { sid?: string; status?: string; to?: string };

async function request(path: "Verifications" | "VerificationCheck", fields: Record<string, string>) {
  const { twilioVerifyApiKeySid, twilioVerifyApiKeySecret, twilioVerifyServiceSid } = runtimeConfig;
  if (!/^VA[0-9a-f]{32}$/i.test(twilioVerifyServiceSid) || !twilioVerifyApiKeySid || !twilioVerifyApiKeySecret) {
    throw new Error("SMS verification is unavailable. Please try again later.");
  }
  const auth = Buffer.from(twilioVerifyApiKeySid + ":" + twilioVerifyApiKeySecret).toString("base64");
  const result = await fetch("https://verify.twilio.com/v2/Services/" + twilioVerifyServiceSid + "/" + path, {
    method: "POST",
    headers: { Authorization: "Basic " + auth },
    body: new URLSearchParams(fields),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000)
  });
  if (!result.ok) {
    if (result.status === 429) throw new Error("Too many requests. Please wait before trying again.");
    throw new Error("SMS verification failed. Request a new code and try again.");
  }
  return await result.json() as Verification;
}

export async function startVerification(phone: string) {
  const result = await request("Verifications", { To: phone, Channel: "sms" });
  if (result.status !== "pending" || result.to !== phone || !result.sid || !/^VE[0-9a-f]{32}$/i.test(result.sid)) {
    throw new Error("Could not start SMS verification.");
  }
  return result.sid;
}

export async function checkVerification(phone: string, sid: string, code: string) {
  if (!/^VE[0-9a-f]{32}$/i.test(sid) || !/^\d{4,10}$/.test(code)) return false;
  const result = await request("VerificationCheck", { VerificationSid: sid, Code: code });
  return result.status === "approved" && result.to === phone && result.sid === sid;
}
