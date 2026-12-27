import { DashboardReadUnavailable, withDashboardRecovery } from "@/lib/community/dashboard-recovery";
import { DashboardRetry } from "@/components/client-experience/dashboard-retry";
import type { ReactNode } from "react";
import { getAuthorizedUser } from "@/lib/auth/guards";

export default async function ClientDashboardLayout({ children }: { children: ReactNode }) {
  const user = await withDashboardRecovery(getAuthorizedUser(["client_user", "barber_user", "shop_owner_user"]));
  if (user instanceof DashboardReadUnavailable) return <DashboardRetry view={user.view} />;
  return children;
}
