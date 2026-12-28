"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { clearBrowserAccountState } from "@/lib/auth/session-isolation";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

type LogoutIssue = "unconfirmed" | "disconnected";
const LogoutPrivacy = createContext<((issue: LogoutIssue) => void) | null>(null);

export function LogoutPrivacyBoundary({ children }: { children: ReactNode }) {
  const [issue, setIssue] = useState<LogoutIssue | null>(null);
  return (
    <LogoutPrivacy.Provider value={setIssue}>
      {issue ? (
        <main className="account-flow page-shell mx-auto grid min-h-dvh content-center px-6">
          <div className="mx-auto w-full max-w-sm space-y-5">
            <div role="alert" className="space-y-3">
              <h1 tabIndex={-1} ref={(node) => node?.focus()}>Sign-out unconfirmed</h1>
              <p>
                {issue === "unconfirmed"
                  ? "This browser was cleared. We couldn’t confirm sign-out on the server. Other sessions may still be active."
                  : "Your session may still be active. Check your connection and try logging out again."}
              </p>
            </div>
            {issue === "unconfirmed" ? (
              <a className="inline-flex min-h-12 items-center underline" href="/login">Return to log in</a>
            ) : <LogoutButton retry />}
          </div>
        </main>
      ) : children}
    </LogoutPrivacy.Provider>
  );
}

async function readLogoutError(response: Response) {
  try {
    const payload = await response.json() as { message?: string; error?: string };
    return { code: payload.error, message: payload.message ?? payload.error ?? `Logout failed with status ${response.status}.` };
  } catch {
    return { code: undefined, message: `Logout failed with status ${response.status}.` };
  }
}

export function LogoutButton({
  className,
  compact = false,
  retry = false
}: {
  className?: string;
  compact?: boolean;
  retry?: boolean;
}) {
  const hideAccount = useContext(LogoutPrivacy);
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pending = useRef(false);
  async function handleLogout() {
    if (pending.current) {
      return;
    }

    pending.current = true;
    setIsLoggingOut(true);
    setErrorMessage(null);

    let issue: LogoutIssue = "disconnected";
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        cache: "no-store"
      });

      if (!response.ok) {
        const failure = await readLogoutError(response);
        if (response.status === 503 && failure.code === "LOGOUT_FAILED") issue = "unconfirmed";
        throw new Error(failure.message);
      }
      const result = await response.json() as { ok?: boolean };
      if (result?.ok !== true) throw new Error("We couldn’t confirm sign-out. Please try again.");
      try {
        await createSupabaseBrowserClient()?.auth.signOut({ scope: "local" });
      } catch {
        // The server already signed out. Still clear this browser's private data.
      }
      queryClient.clear();
      clearBrowserAccountState();
      if (retry) {
        window.location.replace("/login?logged_out=1");
        return;
      }
      router.replace("/login?logged_out=1");
      router.refresh();
    } catch (error) {
      queryClient.clear();
      clearBrowserAccountState();
      hideAccount?.(issue);
      const fallback = error instanceof Error ? error.message : "Unable to log out.";
      setErrorMessage(hideAccount ? "Sign-out still unconfirmed. Please try again." : fallback);
      pending.current = false;
      setIsLoggingOut(false);
    }
  }

  return (
    <div className={cn("space-y-2", className)}>
      <Button
        type="button"
        variant={compact ? "ghost" : "secondary"}
        className={compact ? "min-h-11 w-full justify-start px-3" : "w-full"}
        onClick={handleLogout}
        disabled={isLoggingOut}
      >
        <LogOut className="h-4 w-4" />
        {isLoggingOut ? "Logging out..." : retry ? "Retry log out" : "Log out"}
      </Button>
      {errorMessage ? (
        <p className="text-xs leading-5 text-red-200" role="alert">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
