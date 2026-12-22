import {getCurrentUserFromServer} from "@/lib/auth/session";
import {isRoleAllowed} from "@/lib/auth/roles";
import {isolatedDatabase} from "@/lib/community/server";
export async function POST(req:Request){
  if(req.headers.get("origin")!==new URL(req.url).origin) return new Response(null,{status:403});
  const {user,authenticated,mode}=await getCurrentUserFromServer();
  if(mode!=="supabase" || !authenticated || user.accountStatus!=="active" ||
   !isRoleAllowed(user.role,["client_user","barber_user","shop_owner_user"])) return new Response(null,{status:403});
  try {
    const {data,error}=await isolatedDatabase().rpc("my_social_export",{actor_id:user.id});
    if(error||!data)return new Response(null,{status:403});
    return Response.json(data,{headers:{"Cache-Control":"private, no-store","Content-Disposition":'attachment; filename="my-social-text.json"'}});
  }catch{return new Response(null,{status:503});}
}