"use client";

import { useEffect, useRef, useState } from "react";
import { clearStep } from "./signup-progress-state";
import { SignupProgress } from "./signup-progress";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function PendingEmail({email, onBack}:{email:string; onBack:()=>void}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(60);
  const [notice, setNotice] = useState("");
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait(n => Math.max(0,n-1)), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  useEffect(() => {
    let active = true;
    let pending = false;
    let followUp = false;
    const client = createSupabaseBrowserClient();
    async function resume() {
      if (!active || !client || document.hidden) return;
      if (pending) { followUp = true; return; }
      pending = true;
      try {
        const { data, error } = await client.auth.getUser();
        if (active && !error && data.user?.email_confirmed_at &&
            data.user.email?.toLowerCase() === email.toLowerCase()) {
          active = false;
          clearStep("inbox");
          window.location.replace("/verify-contact");
        }
      } finally {
        pending = false;
        if (active && followUp) { followUp = false; check(); }
      }
    }
    const check = () => { void resume().catch(() => undefined); };
    const listener = client?.auth.onAuthStateChange(event => {
      if (event === "SIGNED_IN") window.setTimeout(check, 0);
    });
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    check();
    return () => {
      active = false;
      listener?.data.subscription.unsubscribe();
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [email]);

  async function resend() {
    if (sending.current || wait) return;
    sending.current = true;
    setBusy(true);
    setNotice("");
    try {
      const client = createSupabaseBrowserClient();
      if (!client) throw Error();
      const {error} = await client.auth.resend({
        type: "signup", email,
        options: {emailRedirectTo: window.location.origin + "/auth/callback"}
      });
      if (error) throw error;
      setNotice("Check your inbox for the newest confirmation link.");
    } catch {
      setNotice("We couldn’t confirm delivery. Check your inbox before trying again.");
    } finally {
      setWait(60);
      sending.current = false;
      setBusy(false);
    }
  }

  return <main className="account-flow page-shell min-h-[100dvh] grid place-items-center py-6">
    <Card className="account-sheet w-full max-w-lg rounded-[34px] p-6 sm:p-8">
      <SignupProgress step={2} />
      <h1 tabIndex={-1} ref={heading} className="mt-4 outline-none text-3xl font-semibold">Confirm your email</h1>
      <p className="mt-4">Open the email we sent to <strong className="block break-words">{email}</strong></p>
      <p className="mt-3">Tap the newest link in that email. Open it in this browser to continue to your phone.</p>
      <p className="mt-5 text-sm">No email? Check your spam folder or request a new link.</p>
      <Button type="button" className="mt-3 w-full" data-secondary="" variant="secondary" disabled={busy || wait>0} onClick={resend}>
        {busy ? "Requesting…" : wait ? "Resend email in "+wait+"s" : "Resend confirmation email"}
      </Button>
      <p role="status" className="mt-3 text-sm">{notice}</p>
      <button type="button" disabled={busy} onClick={onBack} className="min-h-12 underline">Go back</button>
      <p className="mt-4 border-t border-gray-200 pt-3 text-sm">Confirmed in a different browser?{" "}
        <Link href="/login">Log in to continue</Link>
      </p>
    </Card>
  </main>;
}
