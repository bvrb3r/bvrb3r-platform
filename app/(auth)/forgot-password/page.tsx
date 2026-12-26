import { isIsolatedRecoveryProject } from "@/lib/auth/password-recovery";
import { RecoveryLinkForm } from "@/components/auth/recovery-link-form";
import { hasEmailDeliveryConfig, hasTwilioDeliveryConfig, isDemoMode } from "@/lib/config/runtime";
import { Suspense } from "react";
import { ForgotPasswordWorkspace } from "@/components/auth/password-reset-workspace";

export default async function ForgotPasswordPage({ searchParams }: {
  searchParams: Promise<{ retry?: string }>;
}) {
  if (isIsolatedRecoveryProject()) {
    const { retry } = await searchParams;
    if (retry === "browser" || retry === "expired") return <RecoveryLinkForm retry={retry} />;
  }
  if (!isDemoMode() && (!hasEmailDeliveryConfig() || !hasTwilioDeliveryConfig())) {
    return <RecoveryLinkForm />;
  }
  return (
    <Suspense fallback={null}>
      <ForgotPasswordWorkspace />
    </Suspense>
  );
}
