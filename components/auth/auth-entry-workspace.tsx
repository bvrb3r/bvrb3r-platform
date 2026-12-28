"use client";

import { clearStep, readStep, rememberStep, passwordHint } from "./signup-progress-state";
import { PendingEmail } from "./pending-email";
import { UsernameField, useUsername } from "./username-field";
import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { SignupProgress } from "./signup-progress";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getDemoLauncherAccounts } from "@/lib/auth/demo-auth";
import { clearBrowserAccountState } from "@/lib/auth/session-isolation";
import { normalizeSafePostAuthReturnPath } from "@/lib/auth/post-auth-return";
import { SIGNUP_ROLE_INTENT_METADATA_KEY, type SignupRoleIntent } from "@/lib/auth/signup-role-intent";
import { isDemoMode } from "@/lib/config/runtime";
import { clearKioskDeviceState } from "@/lib/kiosk/client";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type AuthMode = "login" | "signup";

const demoAccounts = getDemoLauncherAccounts();

async function startDemoSession(email: string): Promise<Route> {
  const response = await fetch("/auth/demo", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ email }),
  });

  const body = (await response.json().catch(() => ({}))) as { error?: string; redirectTo?: string };
  if (!response.ok || !body.redirectTo) {
    throw new Error(body.error ?? "Unable to start the demo session.");
  }

  return body.redirectTo as Route;
}

function getUnlockShopId(searchParams: ReturnType<typeof useSearchParams>) {
  const explicit = searchParams.get("unlockKiosk");
  if (explicit) {
    return explicit;
  }

  if (searchParams.get("unlock") !== "true") {
    return null;
  }

  const redirect = searchParams.get("redirect");
  if (!redirect?.startsWith("/kiosk/")) {
    return null;
  }

  const [, , shopId] = redirect.split("/");
  if (!shopId) return null;
  try { return decodeURIComponent(shopId); } catch { return null; }
}

function getSearchFeedback(searchParams: ReturnType<typeof useSearchParams>) {
  const authError = searchParams.get("error");
  if (authError) {
    return {
      kind: "error" as const,
      message: "We couldn’t finish signing you in. Use the newest link or log in again.",
    };
  }

  if (searchParams.get("password_reset") === "1") {
    return {
      kind: "success" as const,
      message: "Password updated. Log in with your new password.",
    };
  }

  if (searchParams.get("account") === "disabled") {
    return {
      kind: "error" as const,
      message: "This account is disabled. Contact support if you believe this is a mistake.",
    };
  }

  if (searchParams.get("owner_review") === "1") {
    return {
      kind: "success" as const,
      message: "Owner review is active. Sign in with an approved test account.",
    };
  }

  return null;
}

export function AuthEntryWorkspace({
  mode,
  signupEnabled = true,
}: {
  mode: AuthMode;
  signupEnabled?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [navigating, startTransition] = useTransition();
  const [submitting, setSubmitting] = useState(false);
  const username = useUsername();
  const [pendingEmail, setPendingEmail] = useState("");
  const [birthday, setBirthday] = useState("");

  async function requestAgeReceipt(method: "email" | "google" | "apple"): Promise<string | null> {
    if (!birthday) {
      setErrorMessage("Enter your date of birth to join.");
      return null;
    }
    const response = await fetch("/api/auth/signup-age", {
      method: "POST",
      headers: {"Content-Type":"application/json"},
      body: JSON.stringify({born: birthday, method})
    });
    if (!response.ok) {
      setErrorMessage(response.status === 422
        ? "You must be 18 or older to join BVRB3R. Check your birth date."
        : "We couldn’t check your date of birth. Please try again.");
      return null;
    }
    const body: unknown = await response.json().catch(() => null);
    const receipt = body && typeof body === "object" && "receipt" in body ? body.receipt : null;
    if (typeof receipt !== "string" || !receipt.trim()) {
      setErrorMessage("We couldn’t check your date of birth. Please try again.");
      return null;
    }
    return receipt;
  }
  const [showPassword, setShowPassword] = useState(false);
  const [passwordLength, setPasswordLength] = useState(0);
  useEffect(() => {
    if (mode !== "signup") return;
    const inbox = readStep("inbox");
    if (inbox && inbox.value.includes("@")) setPendingEmail(inbox.value);
  }, [mode]);
  const inFlight = useRef(false);
  const isPending = submitting || navigating;

  async function submit(action: () => Promise<void>) {
    if (inFlight.current || navigating) return;
    inFlight.current = true;
    setSubmitting(true);
    try {
      await action();
    } catch {
      setErrorMessage("We couldn’t connect. Check your connection and try again.");
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const unlockKiosk = getUnlockShopId(searchParams);
  const nextPath = useMemo(
    () => normalizeSafePostAuthReturnPath(searchParams.get("redirect")) ?? "/post-auth",
    [searchParams],
  );
  const isProductionAuth = Boolean(supabase);
  const title = mode === "login" ? "Welcome back to BVRB3R." : "Join BVRB3R.";
  const subtitle =
    mode === "login"
      ? "Sign in to see your feed, messages and appointments."
      : "Find your next cut, follow creators and share your style. Joining is free.";
  const searchFeedback = getSearchFeedback(searchParams);
  const visibleError =
    errorMessage ?? (searchFeedback?.kind === "error" ? searchFeedback.message : null);
  const visibleSuccess =
    (searchFeedback?.kind === "success" ? searchFeedback.message : null);

  async function persistSignupRoleIntent(role: SignupRoleIntent) {
    const response = await fetch("/api/auth/signup-intent", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ role }),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error ?? "Could not start signup.");
    }
  }

  async function handleOAuth(provider: "google" | "apple") {
    setErrorMessage(null);
    if (!supabase) {
      setErrorMessage("Supabase auth is not configured in this runtime. Use local demo mode below.");
      return;
    }

    if (mode === "signup") {
      try {
        if (!(await requestAgeReceipt(provider))) return;
        await persistSignupRoleIntent("client");
      } catch {
        setErrorMessage("Unable to start signup. Check your connection and try again.");
        return;
      }
    }

    const callbackUrl = new URL("/auth/callback", window.location.origin);
    if (nextPath !== "/post-auth") {
      callbackUrl.searchParams.set("next", nextPath);
    }
    const redirectTo = callbackUrl.toString();
    clearBrowserAccountState();
    console.info("[auth] OAuth sign-in started", { provider });

    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo,
        queryParams: provider === "google" ? { prompt: "select_account" } : undefined,
      },
    });

    if (error) {
      setErrorMessage("We couldn’t start sign-in. Try again.");
    }
  }

  function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void submit(() => authenticate(form));
  }

  async function authenticate(form: HTMLFormElement) {
    setErrorMessage(null);
    const formData = new FormData(form);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const fullName = String(formData.get("fullName") ?? "").trim();
    const phone = String(formData.get("phone") ?? "").trim();
    const selectedRole = mode === "signup" ? "client" : null;

    if (!email || !password) {
      setErrorMessage("Email and password are required.");
      return;
    }

    if (mode === "signup" && (!fullName || !phone)) {
      setErrorMessage("Full name, email, phone number, and password are required.");
      return;
    }

    if (!supabase) {
      try {
        const redirectTo = await startDemoSession(
          email || demoAccounts[0]?.user.email || "owner@bvrb3r.demo",
        );
        if (unlockKiosk) {
          clearKioskDeviceState();
        }
        startTransition(() => {
          router.replace(redirectTo);
        });
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : "Unable to continue in demo mode.");
      }
      return;
    }

    if (mode === "signup") {
      if (!(await username.verify())) return;
      const receipt = await requestAgeReceipt("email");
      if (!receipt) return;
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          data: {
            full_name: fullName,
            signup_username: username.handle,
            signup_age_receipt: receipt,
            phone,
            [SIGNUP_ROLE_INTENT_METADATA_KEY]: selectedRole,
            primary_onboarding_role: selectedRole,
          },
        },
      });

      if (error) {
        if (await username.verify()) setErrorMessage("We couldn’t confirm signup. Check your inbox before trying again.");
        return;
      }

      if (data.session) {
        startTransition(() => {
          if (unlockKiosk) {
            clearKioskDeviceState();
          }
          router.replace("/verify-contact");
        });
        return;
      }

      rememberStep("inbox", email);
      setPasswordLength(0);
      setPendingEmail(email);
      setBirthday("");
      setShowPassword(false);
      username.change("");
      form.reset();
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error?.code === "email_not_confirmed") {
      rememberStep("inbox", email);
      setPasswordLength(0);
      setShowPassword(false);
      form.reset();
      setPendingEmail(email);
      return;
    }
    if (error) {
      setErrorMessage(error.status === 429
        ? "Too many attempts. Wait before trying again."
        : "We couldn’t sign you in. Check your email and password or use Forgot password.");
      return;
    }

    clearStep("inbox");
    startTransition(() => {
      if (unlockKiosk) {
        clearKioskDeviceState();
      }
      if (nextPath === "/post-auth") {
        router.replace("/post-auth");
      } else {
        router.replace(`/post-auth?redirect=${encodeURIComponent(nextPath)}`);
      }
    });
  }

  if (pendingEmail) return <PendingEmail email={pendingEmail} onBack={()=>{clearStep("inbox");setPendingEmail("");}} />;

  return (
    <section className="account-flow page-shell safe-top-pad app-safe-bottom flex min-h-[100svh] min-h-[100dvh] items-start py-6 sm:items-center sm:py-10">
      <div
        className={`mx-auto grid w-full gap-4 ${isProductionAuth ? "max-w-lg" : "lg:grid-cols-[1fr_0.9fr]"}`}
      >
        <Card className="account-sheet rounded-[34px] p-6 sm:p-8 lg:p-10">
          {mode === "signup" && <SignupProgress step={1} />}
          <h1 className="mt-5 text-balance text-4xl font-semibold sm:text-5xl" data-display="true">
            {title}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-white/66 sm:text-base">{subtitle}</p>

          <div className="mt-5 grid gap-3">
            <form onSubmit={handleEmailSubmit} aria-busy={isPending} className="grid gap-4">
              {mode === "signup" && (
                <>
                  <label className="grid gap-1 text-sm">
                    Full name
                    <Input name="fullName" required placeholder="Full name" autoComplete="name" />
                  </label>
                  <label className="grid gap-1 text-sm">
                    Date of birth
                    <Input type="date" required autoComplete="bday" min="1900-01-01"
                      value={birthday} onChange={e=>setBirthday(e.target.value)} />
                    <span className="text-xs text-white/70">You must be 18 or older. Your birthday stays private.</span>
                  </label>
                  {supabase && <UsernameField state={username} busy={isPending} />}
                  <label className="grid gap-1 text-sm">
                    Phone number
                    <Input
                      name="phone"
                      required
                      placeholder="Phone number"
                      type="tel"
                      autoComplete="tel"
                    />
                    <span className="text-xs text-white/70">After email confirmation, tap Send code to get a text.</span>
                  </label>
                </>
              )}
              <label className="grid gap-1 text-sm">
                Email
                <Input
                  name="email"
                  required
                  placeholder="Email"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                />
              </label>
              <div className="grid gap-1 text-sm">
                <label htmlFor="account-password">Password</label>
                <div className="relative">
                  <Input
                    id="account-password"
                    aria-describedby={mode === "signup" ? "password-length" : undefined}
                    onChange={event => setPasswordLength(event.currentTarget.value.length)}
                    className="pr-20"
                    name="password"
                    required
                    placeholder="Password"
                    type={showPassword ? "text" : "password"}
                    minLength={mode === "signup" ? 8 : undefined}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                  />
                  <button
                    type="button"
                    className="absolute inset-y-0 right-0 px-4"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((value) => !value)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                {mode === "signup" && (
                  <span id="password-length" aria-live="polite" className="text-xs text-white/70">{passwordHint(passwordLength)}</span>
                )}
              </div>
              {mode === "login" ? (
                <Link
                  href="/forgot-password"
                  className="w-fit text-sm text-[#e0f6a0] underline-offset-4 hover:underline"
                >
                  Forgot password?
                </Link>
              ) : null}
              <Button type="submit" className="h-12 w-full" disabled={isPending}>
                {isPending ? "Please wait…" : mode === "login" ? "Log in" : "Continue to email confirmation"}
              </Button>
            </form>
            {isProductionAuth &&
              (["google", "apple"] as const).map((provider) => {
                const enabled =
                  provider === "google"
                    ? process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED
                    : process.env.NEXT_PUBLIC_APPLE_AUTH_ENABLED;
                return enabled === "true" ? (
                  <Button
                    key={provider}
                    type="button"
                    variant="secondary"
                    className="h-12 w-full"
                    onClick={() => void submit(() => handleOAuth(provider))}
                    disabled={isPending}
                  >
                    Continue with {provider === "google" ? "Google" : "Apple"}
                  </Button>
                ) : null;
              })}
          </div>

          {visibleError ? (
            <p role="alert" className="mt-4 text-sm leading-7 text-[#ff8f8f]">
              {visibleError}
            </p>
          ) : null}
          {visibleSuccess ? (
            <p role="status" className="mt-4 text-sm leading-7 text-[#e4f9b8]">
              {visibleSuccess}
            </p>
          ) : null}

          {mode === "login" && !signupEnabled ? (
            <p className="mt-6 text-sm leading-7 text-white/52">
              This production build is limited to approved owner-review accounts.
            </p>
          ) : (
            <p className="mt-6 text-sm leading-7 text-white/52">
              {mode === "login" ? "Need an account?" : "Already have an account?"}{" "}
              <Link href={mode === "login" ? "/signup" : "/login"} className="min-w-12 justify-center text-[#e0f6a0]">
                {mode === "login" ? "Create account" : "Log in"}
              </Link>
            </p>
          )}
          {unlockKiosk ? (
            <p className="mt-3 text-sm leading-7 text-[#e4f9b8]">
              Staff sign-in will unlock kiosk mode on this device and return you to the protected
              operator flow.
            </p>
          ) : null}
        </Card>

        {!isProductionAuth && isDemoMode() ? (
          <Card className="account-sheet rounded-[34px] p-6 sm:p-8 lg:p-10">
            <p className="surface-label">Local demo</p>
            <div className="mt-5 grid gap-3">
              {demoAccounts.map((account) => (
                <button
                  key={account.user.id}
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    void startDemoSession(account.user.email)
                      .then((redirectTo) => router.replace(redirectTo))
                      .catch((error) =>
                        setErrorMessage(error instanceof Error ? error.message : "Demo sign-in failed."),
                      )
                  }
                  className="flex w-full items-start justify-between gap-4 rounded-[22px] border border-white/8 bg-black/20 px-4 py-4 text-left hover:border-[#C4F24E]/20 hover:bg-black/30 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  <span className="min-w-0">
                    <span className="block text-base font-medium text-white">{account.user.name}</span>
                    <span className="mt-1 block text-[11px] uppercase tracking-[0.22em] text-[#e0f6a0]">
                      {account.roleLabel}
                    </span>
                    <span className="mt-2 block text-sm leading-6 text-white/58">
                      {account.description}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-xs text-white/42">{account.user.email}</span>
                </button>
              ))}
            </div>
            <p className="mt-5 text-sm leading-7 text-white/52">
              Demo mode stays available locally when Supabase auth is not configured.
            </p>
          </Card>
        ) : null}
      </div>
    </section>
  );
}
