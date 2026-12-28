"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { clearStep, readStep, rememberStep, smsWaitSeconds } from "./signup-progress-state";
import { SignupProgress } from "./signup-progress";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  useSendPhoneVerificationMutation,
  useUpdateContactVerificationMutation,
  useVerifyPhoneVerificationMutation
} from "@/lib/onboarding/client";
import { openAfterVerification } from "./open-after-verification";
import { PendingEmail } from "./pending-email";

const uncertainDelivery = "We couldn’t confirm delivery. Check the number. If a code arrived, enter it below.";
const limited = "Too many requests. Wait before requesting another code.";
const loginRequired = "Please log in again to verify your phone.";
const smsUnavailable = "Text delivery is unavailable. Please try again later.";

type Details = {
  email: string;
  emailVerified: boolean;
  fullName: string;
  phone: string;
  phoneVerified: boolean;
};

export function ContactVerificationWorkspace({initial, accountId}: {initial: Details; accountId?: string}) {
  const send = useSendPhoneVerificationMutation();
  const verify = useVerifyPhoneVerificationMutation();
  const update = useUpdateContactVerificationMutation();
  const [phone, setPhone] = useState(initial.phone);
  const [editing, setEditing] = useState(!initial.phone);
  const [needsName, setNeedsName] = useState(!initial.fullName.trim());
  const [code, setCode] = useState("");
  const [entering, setEntering] = useState(false);
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [error, setError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const locked = useRef(false);
  // Focus on mount, without moving the cursor on subsequent timer updates.
  const focusCode = useCallback((field: HTMLInputElement | null) => {
    field?.focus();
  }, []);
  const busy = send.isPending || verify.isPending || update.isPending || leaving;

  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait(n => Math.max(0,n-1)), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  useEffect(() => {
    if (!initial.emailVerified || !accountId) return;
    clearStep("inbox");
    const request = readStep("sms-request");
    const cooldown = readStep("sms-wait");
    const saved = readStep("sms");
    const pending = request?.value === accountId;
    const confirmed = saved?.value === accountId;
    const attempt = pending ? request : cooldown?.value === accountId ? cooldown : confirmed ? saved : null;
    if (!attempt) return;
    setWait(Math.max(0, smsWaitSeconds - Math.floor(attempt.elapsed / 1000)));
    if (attempt === cooldown) {
      setError(limited);
      return;
    }
    const canEnterCode = Boolean(initial.phone && initial.fullName.trim());
    if (pending) setError(canEnterCode ? uncertainDelivery :
      "We couldn’t confirm delivery. Check your details and enter your phone number again before retrying.");
    if (canEnterCode) {
      setEntering(true);
      setSent(confirmed && !pending);
    }
  }, [accountId, initial.emailVerified, initial.phone, initial.fullName]);

  if (!initial.emailVerified) {
    return <PendingEmail email={initial.email} onBack={()=>window.location.replace("/login")} />;
  }

  function finish() {
    clearStep("inbox");
    clearStep("sms-request");
    clearStep("sms-wait");
    clearStep("sms");
    if (accountId) rememberStep("welcome", accountId);
    setLeaving(true);
    // Read the verified server session afresh. Active social users land on Home.
    openAfterVerification();
  }

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current || busy || wait || !phone.trim()) return;
    const details = new FormData(event.currentTarget);
    locked.current = true;
    setError("");
    let requested = false;
    try {
      if (needsName) {
        const result = await update.mutateAsync({
          firstName: String(details.get("firstName") ?? "").trim(),
          lastName: String(details.get("lastName") ?? "").trim(),
          email: initial.email, phone
        });
        setNeedsName(false);
        if (result.canContinue) { finish(); return; }
      }
      setWait(smsWaitSeconds);
      // A refresh can interrupt the response after delivery has already begun.
      // Keep just the subject and time. Only a valid response acknowledges a send.
      if (accountId) {
        clearStep("sms");
        clearStep("sms-wait");
        rememberStep("sms-request", accountId);
      }
      setSent(false);
      setCode("");
      requested = true;
      const result = await send.mutateAsync({phone: phone.trim()});
      if (result.degraded) {
        clearStep("sms-request");
        setError(smsUnavailable);
        return;
      }
      if (typeof result.phone !== "string" || !result.phone.trim()) throw new Error("Missing phone confirmation");
      clearStep("sms-request");
      if (accountId) rememberStep("sms", accountId);
      setPhone(result.phone);
      setEditing(false);
      setSent(true);
      setEntering(true);
    } catch (failure) {
      // The onboarding client preserves HTTP status. Never echo provider diagnostics.
      const status = failure instanceof Error && "status" in failure ? failure.status : undefined;
      const invalidPhone = status === 400 && failure instanceof Error &&
        failure.message === "A valid phone number is required.";
      if (requested && status === 503 && failure instanceof Error &&
          failure.message === "SMS verification is unavailable. Please try again later.") {
        clearStep("sms-request");
        setError(smsUnavailable);
        return;
      }
      if (invalidPhone || status === 401 || status === 403 || status === 429) {
        if (requested) clearStep("sms-request");
        if (status === 429) {
          if (accountId) rememberStep("sms-wait", accountId);
          setWait(smsWaitSeconds);
          setError(limited);
        } else {
          setWait(0);
          if (invalidPhone) setEditing(true);
          setError(invalidPhone ? "Enter a valid phone number and try again." :
            status === 401 ? loginRequired : "Confirm your email before requesting a code.");
        }
        return;
      }
      if (!requested) {
        setError("We couldn’t save your details. Check your connection and try again.");
        return;
      }
      setEntering(true);
      setEditing(false);
      setError(uncertainDelivery);
    } finally {
      locked.current = false;
    }
  }

  async function checkCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current || busy || !/^\d{4,8}$/.test(code.trim()) || !phone.trim() || needsName) return;
    locked.current = true;
    setError("");
    try {
      const result = await verify.mutateAsync({code: code.trim(), phone});
      if (result.phoneVerified && result.canContinue) {
        setCode("");
        finish();
      } else if (result.phoneVerified) {
        setCode("");
        clearStep("sms-request");
        clearStep("sms-wait");
        clearStep("sms");
        setError("Phone confirmed. Reload to finish checking your account.");
      } else {
        setError("We couldn’t verify that code. Check the latest text and try again.");
      }
    } catch {
      setError("We couldn’t verify that code. Check your connection and the latest text.");
    } finally {
      locked.current = false;
    }
  }

  return <main className="account-flow page-shell safe-top-pad app-safe-bottom grid min-h-[100dvh] place-items-center py-6">
    <Card className="account-sheet w-full max-w-lg rounded-[34px] p-6 sm:p-8">
      <SignupProgress step={3} />
      <h1 className="mt-4 text-3xl font-semibold" data-display="true">Verify your phone</h1>
      <p className="mt-2">Email confirmed{initial.fullName.trim() ? ", " + initial.fullName.trim().split(/\s+/)[0] : ""}. One last step to open your feed.</p>
      <form id="request-phone-code" className="mt-5 grid gap-4" onSubmit={requestCode}>
        {needsName && <>
          <label>First name<Input required name="firstName" autoComplete="given-name" /></label>
          <label>Last name<Input required name="lastName" autoComplete="family-name" /></label>
        </>}
        {editing ? <label>Phone number
          <Input required minLength={7} type="tel" autoComplete="tel" value={phone} disabled={busy}
            onChange={e=>{setPhone(e.target.value);setSent(false);setEntering(false);setCode("");}} />
        </label> : <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status">{sent ? "Code sent to" : "Text a code to"} •••• {phone.slice(-4)}</p>
          <button type="button" disabled={busy} className="min-h-11 text-sm text-[#c4f24e]"
            onClick={()=>{setEditing(true);setError("");}}>Change number</button>
        </div>}
      </form>
      {entering && !needsName && !editing && <form onSubmit={checkCode} className="mt-5 grid gap-4">
        <label className="grid gap-2">Verification code
          <Input ref={focusCode} required inputMode="numeric" autoComplete="one-time-code" minLength={4} maxLength={8} pattern="[0-9]{4,8}"
            placeholder="Enter code" value={code} onChange={e=>setCode(e.target.value.trim())} />
        </label>
        <Button type="submit" className="h-12 w-full" disabled={busy || !/^\d{4,8}$/.test(code)}>
          {leaving?"Opening Home…":verify.isPending?"Verifying…":"Verify and open Home"}
        </Button>
      </form>}
        <Button form="request-phone-code" data-secondary={entering && !editing ? "" : undefined} type="submit" variant={entering && !editing?"secondary":"primary"} className="mt-3 h-12 w-full"
          disabled={busy || wait>0 || !phone.trim()}>
          {send.isPending ? "Sending…" : wait ? "Resend in "+wait+"s" : sent && !editing ? "Resend code" : "Send code"}
        </Button>
      {!entering && !needsName && !editing && <button type="button" className="mt-3 min-h-11 text-sm text-[#c4f24e]"
        onClick={()=>setEntering(true)}>I already have a code</button>}
      {error && <p role="alert" className="mt-4 text-sm text-[#ffabab]">{error}</p>}
      {error === loginRequired && <a href="/login" className="mt-2 inline-flex min-h-11 items-center text-[#c4f24e]">Log in to continue</a>}
    </Card>
  </main>;
}
