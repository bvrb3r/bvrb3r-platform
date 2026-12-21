import {isClientRole} from "@/lib/auth/roles";
import {ScopedOverview} from "@/components/client-experience/scoped-overview";
import { Suspense } from "react";
import { ClientAppShell } from "@/components/client-experience/client-app-shell";
import { ClientBookingsScreen } from "@/components/client-experience/client-bookings-screen";
import { getClientExperienceContext } from "@/lib/client-experience/session";

export default async function ClientActivityDashboardPage() {
  const context=await getClientExperienceContext();
  if (!isClientRole(context.viewer.role)) return <ScopedOverview actor={context.viewer.id} lane="client"/>;

  return (
    <ClientAppShell activeTab="activity">
      <Suspense fallback={null}>
        <ClientBookingsScreen />
      </Suspense>
    </ClientAppShell>
  );
}
