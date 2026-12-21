import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/auth/logout-button";
import Link from "next/link";
import { getCurrentUserFromServer } from "@/lib/auth/session";
import { resolvePostAuthDestination } from "@/lib/onboarding/service";

export default async function RoleSelectPage() {
  const { user, authenticated } = await getCurrentUserFromServer();
  if (!authenticated) {
    redirect("/login");
  }

  const destination = await resolvePostAuthDestination(user);
  if (destination !== "/role-select") {
    redirect(destination);
  }

  return (
    <main className="mx-auto max-w-lg space-y-5 p-6">
      <h1 className="text-2xl font-bold">Finish setting up your account</h1>
      <p role="alert">We couldn’t confirm your account yet. Check your contact information or try again.</p>
      <Link className="block" href="/verify-contact">Review contact information</Link>
      <Link className="block" href="/post-auth">Retry account setup</Link>
      <LogoutButton />
    </main>
  );
}
