import {cache} from "react";
import {redirect} from "next/navigation";
import {isDemoMode} from "@/lib/config/runtime";
import {community} from "@/lib/community/server";
import {getAuthorizedUser} from "@/lib/auth/guards";

// Share one decision across the layout and page for this server render only.
export const requireProfessionalAccess=cache(async (lane:"barber"|"shop")=>{
  const user=await getAuthorizedUser(["client_user","barber_user","shop_owner_user"]);
  const badges=isDemoMode()
    ? {barber:user.role==="barber_user",shop:user.role==="shop_owner_user"}
    : (await community(user.id).catch(()=>null))?.badges;
  if(badges?.[lane]!==true)redirect("/access-denied");
  return user;
});
