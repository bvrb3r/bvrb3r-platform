import {scopeFor,socialView} from "@/lib/community/model";
import {getCurrentUserFromServer} from "@/lib/auth/session";
import {isRoleAllowed} from "@/lib/auth/roles";
import {community,ageStatus} from "@/lib/community/server";
import {z} from "zod";
const schema=z.object({
 op:z.enum(["report_member","report_message","report_reply","report_invite","appeal","privacy_mode","mention_setting","ask_follow","approve_follow","deny_follow","withdraw_follow","remove_follower","request_setting","ask_chat","accept_chat","decline_chat","withdraw_chat","archive","restore","collect","rename_collection","remove_collection","thread","share_post","hide_person","edit","draft","complete","dismiss","quote","reset_feed","join","leave","read","message","seen","clear_alerts","remove_reply","bio","inbox","post","story","apply","follow","unfollow","block","unblock","mute","unmute","save","unsave","like","unlike","reply","report","delete"]),
 target:z.string().uuid().nullable(),content:z.string().trim().max(2200)
});
export async function POST(req:Request){
  if(req.headers.get("origin")!==new URL(req.url).origin) return new Response(null,{status:403});
  const {user,authenticated,mode}=await getCurrentUserFromServer();
  if(mode!=="supabase" || !authenticated || user.accountStatus!=="active" ||
   !isRoleAllowed(user.role,["client_user","barber_user","shop_owner_user"])) return new Response(null,{status:403});
  if(Number(req.headers.get("content-length"))>11000000) return new Response(null,{status:413});
  let operationStarted=false;
  try{
    if(await ageStatus(user.id)!=="eligible") return new Response(null,{status:403});
    const form=await req.formData();
    // A queued request must not silently execute for a different signed-in account.
    // Older clients omit this hint; the authenticated server session still authorizes every operation.
    const viewer=form.get("viewer");
    if(viewer!==null && viewer!==user.id) return new Response(null,{status:403});
    const {op,target,content}=schema.parse({op:form.get("op"),target:form.get("target"),content:form.get("content")??""});
    if(op==="apply"&&!/^(barber|shop):.{3,500}$/.test(content)) return new Response(null,{status:400});
    const files=form.getAll("media").filter((f):f is File=>f instanceof File && f.size>0);
    const token=z.string().uuid().nullable().parse(form.get("token"));
    const descriptions=z.array(z.string().trim().max(240)).max(4).parse(form.getAll("description"));
    const view=socialView(form.get("view"));
    const scope=scopeFor(view,String(form.get("id")),String(form.get("page")),String(form.get("q")??""));
    // The RPC or a later response-enrichment step can fail after a write commits.
    // An unconfirmed operation must not be advertised as a safe validation retry.
    operationStarted=true;
    return Response.json(await community(user.id,op,target,content,files,scope,{square:form.get("crop")==="square",mono:form.get("color")==="mono"},token??undefined,descriptions,view),{headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return Response.json({error:operationStarted?"Could not confirm the operation. Refresh to verify before retrying.":"Could not save. Check the details or reload and retry."},{status:operationStarted?503:400,headers:{"Cache-Control":"private, no-store"}});
  }
}
