import {getCurrentUserFromServer} from "@/lib/auth/session";
import {isRoleAllowed} from "@/lib/auth/roles";
import {ageStatus} from "@/lib/community/server";
export async function POST(req:Request){
  if(req.headers.get("origin")!==new URL(req.url).origin) return new Response(null,{status:403});
  const {user,authenticated,mode}=await getCurrentUserFromServer();
  if(mode!=="supabase" || !authenticated || user.accountStatus!=="active" ||
   !isRoleAllowed(user.role,["client_user","barber_user","shop_owner_user"])) return new Response(null,{status:403});
  try {
    const date = (await req.json()).date;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return new Response(null,{status:400});
    return Response.json({status:await ageStatus(user.id,date)},{headers:{"Cache-Control":"private, no-store"}});
  } catch { return new Response(null,{status:400}); }
}