import { ClientAppShell } from "@/components/client-experience/client-app-shell";
import { ClientPublicProfileEditor } from "@/components/client-experience/client-public-profile-editor";
import { redirect } from "next/navigation";
import { isClientRole } from "@/lib/auth/roles";
import { getClientExperienceContext } from "@/lib/client-experience/session";

export default async function ClientPublicProfilePage() {
  const context = await getClientExperienceContext();
  const user = context.viewer;

  if (!isClientRole(user.role)) {
    redirect("/dashboard/client?view=edit");
  }

  return (
    <ClientAppShell activeTab="more">
      <ClientPublicProfileEditor user={user} />
    </ClientAppShell>
  );
}
