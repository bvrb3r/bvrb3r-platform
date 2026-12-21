import {z} from "zod";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export function sandboxEnabled(){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  return process.env.VERCEL_ENV!=="production" && process.env.NEXT_PUBLIC_AUTH_MODE==="supabase" &&
    (url==="https://xtgothygxfdiifolfxwa.supabase.co" ||
      (url==="http://127.0.0.1:54321" && process.env.ISOLATED_STRIPE_REHEARSAL==="1"));
}

const change=z.object({
  ticket:z.string().uuid(),request:z.string().uuid(),version:z.string().regex(/^\d+\/\d+$/),
  action:z.enum(["verify","approve","deny","uphold","overturn","appeal","evidence"]),
  body:z.string().trim().min(8).max(1500)
}).strict();

export async function center(mode:string,input?:unknown){
  if(!sandboxEnabled() || !["barber","architect"].includes(mode))return {error:"Unavailable"} as const;
  const parsed=input===undefined?undefined:change.safeParse(input);
  if(parsed && !parsed.success)return {error:"Check your statement and selection."} as const;
  const session=await createSupabaseServerClient();
  const auth=await session?.auth.getUser();
  const user=auth?.data.user;
  if(!user || auth?.error || user.is_anonymous)return {error:"Sign in to continue."} as const;
  const db=createSupabaseAdminClient();
  if(!db)return {error:"Unavailable"} as const;
  const values=parsed?.data;
  const {data,error}=await db.rpc("qa_center",{p_uid:user.id,p_mode:mode,...(values?{
    p_ticket:values.ticket,p_request:values.request,p_version:values.version,p_action:values.action,p_body:values.body
  }:{})});
  if(error || data?.mode!==mode || !Array.isArray(data?.cases))return {error:
    error?.code==="42501"?"Access denied.": "Could not confirm this case. Refresh and check its latest status."} as const;
  return {data} as const;
}
