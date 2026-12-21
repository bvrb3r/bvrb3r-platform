import {requireProfessionalAccess} from "@/lib/community/professional-access";
import {ScopedOverview} from "@/components/client-experience/scoped-overview";
import Link from "next/link";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { OwnerOperationsWorkspace } from "@/components/operations/owner-operations-workspace";

export default async function OwnerDashboardPage() {
  const user = await requireProfessionalAccess("shop");
  if (user.role !== "shop_owner_user") {
    return <ScopedOverview actor={user.id} lane="shop"/>;
  }
  return (
    <><Link className="block p-3" href="/dashboard/client">← Home</Link><DashboardShell
      user={user}
      activeHref="/dashboard/owner"
      title=""
      subtitle=""
      hidePageHeader
      hideShellContext
    >
      <OwnerOperationsWorkspace
        shopIds={[user.ownedShopId ?? "", ...user.locationIds]}
        embedded
      />
    </DashboardShell></>
  );
}
