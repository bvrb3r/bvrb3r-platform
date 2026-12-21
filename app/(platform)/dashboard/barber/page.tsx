import {requireProfessionalAccess} from "@/lib/community/professional-access";
import {ScopedOverview} from "@/components/client-experience/scoped-overview";
import Link from "next/link";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { BarberWorkspace } from "@/components/operations/barber-workspace";

export default async function BarberDashboardPage() {
  const user = await requireProfessionalAccess("barber");
  if (user.role !== "barber_user") {
    return <ScopedOverview actor={user.id} lane="barber"/>;
  }
  return (
    <><Link className="block p-3" href="/dashboard/client">← Home</Link><DashboardShell
      user={user}
      activeHref="/dashboard/barber"
      title=""
      subtitle=""
      hidePageHeader
    >
      <BarberWorkspace barberName={user.name} barberTitle={user.title} barberSubtype={user.barberSubtype} />
    </DashboardShell></>
  );
}
