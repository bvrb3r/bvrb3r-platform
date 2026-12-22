import {scopeFor} from "@/lib/community/model";
import {getCurrentUserFromServer} from "@/lib/auth/session";
import {isRoleAllowed} from "@/lib/auth/roles";
import {community} from "@/lib/community/server";
import {z} from "zod";
const schema=z.object({
 op:z.enum(["request_setting","ask_chat","accept_chat","decline_chat","withdraw_chat","archive","restore","collect","rename_collection","remove_collection","thread","share_post","hide_person","edit","draft","complete","dismiss","quote","reset_feed","join","leave","read","message","seen","clear_alerts","remove_reply","bio","inbox","post","story","apply","follow","unfollow","block","unblock","mute","unmute","save","unsave","like","unlike","reply","report","delete"]),
 target:z.string().uuid().nullable(),content:z.string().trim().max(2200)
});
export async function POST(req:Request){
  if(req.headers.get("origin")!==new URL(req.url).origin) return new Response(null,{status:403});
  const {user,authenticated,mode}=await getCurrentUserFromServer();
  if(mode!=="supabase" || !authenticated || user.accountStatus!=="active" ||
   !isRoleAllowed(user.role,["client_user","barber_user","shop_owner_user"])) return new Response(null,{status:403});
  if(Number(req.headers.get("content-length"))>11000000) return new Response(null,{status:413});
  try{
    const form=await req.formData();
    const {op,target,content}=schema.parse({op:form.get("op"),target:form.get("target"),content:form.get("content")??""});
    if(op==="apply"&&!/^(barber|shop):.{3,500}$/.test(content)) return new Response(null,{status:400});
    const file=form.get("media");
    return Response.json(await community(user.id,op,target,content,file instanceof File?file:undefined,scopeFor(String(form.get("view")),String(form.get("id")),String(form.get("page")),String(form.get("q")??"")),{square:form.get("crop")==="square",mono:form.get("color")==="mono"}),{headers:{"Cache-Control":"private, no-store"}});
  } catch {return Response.json({error:"Could not save. Check the details or reload and retry."},{status:400});}
}
