import {getAuthorizedUser} from "@/lib/auth/guards";
import {community} from "@/lib/community/server";
import {ClientCommunity} from "@/components/client-experience/client-community";
export default async function ClientDashboardPage({searchParams}:{searchParams:Promise<{view?:string}>}){
 const user=await getAuthorizedUser(["client_user","barber_user","shop_owner_user"]);
 const {view}=await searchParams;
 const initial=await community(user.id).catch(()=>null);
 return <ClientCommunity key={user.id} name={user.canonicalFullName??user.name} initial={initial} view={view??"home"}/>;
}
