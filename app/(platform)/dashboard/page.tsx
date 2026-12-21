import { redirect } from "next/navigation";
import { getDefaultRouteForUser } from "@/lib/auth/demo-auth";
import { getCurrentUserFromServer } from "@/lib/auth/session";
import { isRoleAllowed } from "@/lib/auth/roles";
import { resolvePostAuthDestination } from "@/lib/onboarding/service";

export default async function DashboardIndexPage() {
  const { user, authenticated } = await getCurrentUserFromServer();
  if (!authenticated) redirect("/login");
  if (isRoleAllowed(user.role, ["client_user", "barber_user", "shop_owner_user"])) {
    redirect(await resolvePostAuthDestination(user));
  }
  redirect(getDefaultRouteForUser(user));
}
