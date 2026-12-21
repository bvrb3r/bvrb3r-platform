import {ScopedOverview} from "@/components/client-experience/scoped-overview";
import {community} from "@/lib/community/server";
import {redirect} from "next/navigation";
import {isDemoMode} from "@/lib/config/runtime";
import Link from "next/link";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { OwnerOperationsWorkspace } from "@/components/operations/owner-operations-workspace";
import { getAuthorizedUser } from "@/lib/auth/guards";

export default async function OwnerDashboardPage() {
  const user = await getAuthorizedUser(["client_user","barber_user","shop_owner_user"]);
  const flags = isDemoMode() ? {barber:user.role==="barber_user",shop:user.role==="shop_owner_user"} : (await community(user.id).catch(()=>null))?.badges;
  if (!flags?.shop) redirect("/access-denied");
  if (user.role !== "shop_owner_user") {
    return <ScopedOverview actor={user.id} lane="shop"/>;
  }
  return (
    <><Link className="block p-3" href="/dashboard/client">← Client Home</Link><DashboardShell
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
