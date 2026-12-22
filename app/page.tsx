import type { Metadata, Route } from "next";
import { redirect } from "next/navigation";
import { AuthSessionRecovery } from "@/components/auth/auth-session-recovery";
import { SocialWelcome } from "@/components/auth/social-welcome";
import { buildOAuthCallbackRedirectPath, type OAuthCallbackSearchParams } from "@/lib/auth/oauth-callback";
import { getCurrentUserFromServer } from "@/lib/auth/session";
import { isOwnerReviewMode } from "@/lib/config/owner-review";
import { resolvePostAuthDestination } from "@/lib/onboarding/service";

type HomePageProps = {
  searchParams?: Promise<OAuthCallbackSearchParams>;
};

export const metadata: Metadata = {
  title: "BVRB3R — Come for the cut. Stay for the culture.",
  description:
    "Share your style, follow creators, discover barbers and book a cut.",
  alternates: {
    canonical: "/"
  },
  openGraph: {
    title: "BVRB3R — Come for the cut. Stay for the culture.",
    description: "Join the conversation around barber culture.",
    type: "website",
    url: "/"
  }
};

export default async function HomePage({ searchParams }: HomePageProps) {
  const callbackRedirect = buildOAuthCallbackRedirectPath(await (searchParams ?? Promise.resolve({})));
  if (callbackRedirect) {
    redirect(callbackRedirect as Route);
  }

  const session = await getCurrentUserFromServer();
  if (session.mode === "supabase" && session.authenticated) {
    redirect(await resolvePostAuthDestination(session.user));
  }

  return (
    <>
      <AuthSessionRecovery mode="public" />
      <SocialWelcome signupEnabled={!isOwnerReviewMode()} />
    </>
  );
}
