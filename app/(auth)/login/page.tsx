import { LogoutButton } from "@/components/auth/logout-button";
import { Suspense } from "react";
import { AuthEntryWorkspace } from "@/components/auth/auth-entry-workspace";
import { getCurrentUserFromServer } from "@/lib/auth/session";
import { isOwnerReviewMode } from "@/lib/config/owner-review";
import { resolvePostAuthDestination } from "@/lib/onboarding/service";
import { redirect } from "next/navigation";

export default async function LoginPage() {
  const session = await getCurrentUserFromServer();
  if (session.mode === "supabase" && session.authenticated) {
    const destination = await resolvePostAuthDestination(session.user);
    if (destination === "/login?account=disabled") {
      return (
        <main className="mx-auto max-w-md space-y-4 p-6">
          <h1 className="text-2xl font-bold">Account unavailable</h1>
          <p>Access is disabled for this account. Sign out to use another account.</p>
          <LogoutButton />
        </main>
      );
    }
    redirect(destination);
  }

  return (
    <Suspense fallback={null}>
      <AuthEntryWorkspace mode="login" signupEnabled={!isOwnerReviewMode()} />
    </Suspense>
  );
}
