import type { ReactNode } from "react";
import { getAuthorizedUser } from "@/lib/auth/guards";

export default async function ClientDashboardLayout({ children }: { children: ReactNode }) {
  await getAuthorizedUser(["client_user", "barber_user", "shop_owner_user"]);
  return children;
}
