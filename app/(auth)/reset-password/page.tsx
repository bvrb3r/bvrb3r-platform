import { isIsolatedRecoveryProject } from "@/lib/auth/password-recovery";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ResetPasswordWorkspace } from "@/components/auth/password-reset-workspace";

type ResetParams = { type?: string; code?: string; error?: string; error_code?: string };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<ResetParams> }) {
  const params = await searchParams;
  // Exchange once before mounting any browser auth listeners in the staging app.
  if (isIsolatedRecoveryProject() && params.type === "recovery") {
    if (params.error || params.error_code || typeof params.code !== "string" || !params.code) {
      redirect("/forgot-password?retry=expired");
    }
    const query = new URLSearchParams({ type: "recovery", code: params.code });
    redirect(`/auth/callback/exchange?${query.toString()}` as Route);
  }
  return (
    <Suspense fallback={null}>
      <ResetPasswordWorkspace />
    </Suspense>
  );
}
