import { RecoveryLinkForm } from "@/components/auth/recovery-link-form";
import { hasEmailDeliveryConfig, hasTwilioDeliveryConfig, isDemoMode } from "@/lib/config/runtime";
import { Suspense } from "react";
import { ForgotPasswordWorkspace } from "@/components/auth/password-reset-workspace";

export default function ForgotPasswordPage() {
  if (!isDemoMode() && (!hasEmailDeliveryConfig() || !hasTwilioDeliveryConfig())) {
    return <RecoveryLinkForm />;
  }
  return (
    <Suspense fallback={null}>
      <ForgotPasswordWorkspace />
    </Suspense>
  );
}
