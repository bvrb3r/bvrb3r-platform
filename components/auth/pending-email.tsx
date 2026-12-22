"use client";

import { useEffect, useRef, useState } from "react";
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

  return <main className="page-shell min-h-[100dvh] grid place-items-center py-6">
    <Card className="w-full max-w-lg rounded-[34px] p-6 sm:p-8">
      <p className="text-sm text-[#c4f24e]">BVRB3R · Signup in progress</p>
      <h1 tabIndex={-1} ref={heading} className="mt-4 text-3xl font-semibold">Confirm your email</h1>
      <p className="mt-4">Look for a confirmation link at <strong className="break-all">{email}</strong>.</p>
      <ol className="my-6 list-decimal space-y-3 pl-5 text-white/80">
        <li>Open the newest link in the browser you used to sign up. Check spam if it hasn’t arrived.</li>
        <li>Verify your phone by text when prompted.</li>
        <li>Confirm you’re 18 or older to open your feed.</li>
      </ol>
      <Link href="/login" className="block rounded-full bg-[#c4f24e] px-4 py-3 text-center font-semibold text-black">Already confirmed? Log in</Link>
      <Button type="button" className="mt-3 w-full" variant="secondary" disabled={busy || wait>0} onClick={resend}>
        {busy ? "Requesting…" : wait ? "Resend email in "+wait+"s" : "Resend confirmation email"}
      </Button>
      <p role="status" className="mt-3 text-sm">{notice}</p>
      <button type="button" disabled={busy} onClick={onBack} className="min-h-12 underline">Go back</button>
    </Card>
  </main>;
}
