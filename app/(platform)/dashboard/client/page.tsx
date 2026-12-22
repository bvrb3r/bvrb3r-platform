import { getAuthorizedUser } from "@/lib/auth/guards";
import { community } from "@/lib/community/server";
import { scopeFor, socialView } from "@/lib/community/model";
import { ClientCommunity } from "@/components/client-experience/client-community";

type Params = { view?: string; id?: string; q?: string; page?: string };
export default async function ClientDashboardPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await getAuthorizedUser(["client_user", "barber_user", "shop_owner_user"]);
  const params = await searchParams;
  const view = socialView(params.view);
  const id = typeof params.id === "string" ? params.id : undefined;
  const page = typeof params.page === "string" ? params.page : undefined;
  const q = params.q;
  const scope = scopeFor(view, id, page, typeof q === "string" ? q : "");
  const initial = await community(user.id, "read", null, "", undefined, scope).catch(() => null);
  return (
    <ClientCommunity
      key={[user.id, view, id, page, scope.term].join("/")}
      name={user.canonicalFullName ?? user.name}
      term={scope.term}
      initial={initial}
      view={view}
      subject={scope.subject}
      page={scope.page_no}
    />
  );
}
