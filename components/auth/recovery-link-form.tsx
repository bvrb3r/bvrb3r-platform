"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { isIsolatedRecoveryProject, PASSWORD_RESET_GENERIC_FAILURE, PASSWORD_RESET_GENERIC_SUCCESS, PASSWORD_RESET_REDIRECT_TO } from "@/lib/auth/password-recovery";

export function RecoveryLinkForm({ retry }: { retry?: "browser" | "expired" }) {
  const staging = isIsolatedRecoveryProject();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "limited" | "failed">("idle");
  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "sending" || state === "sent") return;
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setState("sending");
    try {
      const client = createSupabaseBrowserClient();
      if (!client) throw new Error();
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: PASSWORD_RESET_REDIRECT_TO });
      setState(error?.status === 429 ? "limited" : error ? "failed" : "sent");
    } catch {
      setState("failed");
    }
  }

  return (
    <main className="account-flow page-shell mx-auto grid min-h-dvh max-w-md content-center gap-5 px-6">
      <h1 className="text-4xl font-semibold tracking-tight">Reset your password</h1>
      {staging && retry && state === "idle" && (
        <p role="alert">{retry === "browser"
          ? "This window cannot verify the reset request. Return to the window where you requested it and request a new link."
          : "This reset link could not be verified. Request a new link and use only the latest email."}</p>
      )}
      <p>Enter your account email. Open the reset link in this browser.</p>
      {staging && <p>Keep this window open. If you read email in another browser or profile, copy the link from the newest email and paste it into this window’s address bar. Never share the link.</p>}
      {state === "sent" ? <div className="grid gap-3">
          <p role="status">{PASSWORD_RESET_GENERIC_SUCCESS}</p>
          <p>Check your spam folder too. Use the newest link.</p>
          <button type="button" className="min-h-12 underline" onClick={() => setState("idle")}>Try another email</button>
        </div> : (
        <form className="grid gap-4" onSubmit={request} aria-busy={state === "sending"}>
          <label className="grid gap-2">Email
            <Input required type="email" name="email" autoComplete="email" />
          </label>
          {state === "limited" && (
            <p role="alert">Too many reset requests. Wait before trying again. Check your inbox for a recent link.</p>
          )}
          {state === "failed" && <p role="alert">{PASSWORD_RESET_GENERIC_FAILURE}</p>}
          <Button className="w-full" type="submit" disabled={state === "sending"}>
            {state === "sending" ? "Sending…" : "Send reset link"}
          </Button>
        </form>
      )}
      <Link href="/login" className="py-3 text-[#c4f24e]">Back to log in</Link>
    </main>
  );
}
