import Stripe from "npm:stripe@18.5.0";
import {createClient} from "npm:@supabase/supabase-js@2.49.8";
const url=Deno.env.get("SUPABASE_URL");
if(url!=="https://xtgothygxfdiifolfxwa.supabase.co") throw Error("Wrong sandbox");
const db=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),{
  auth:{autoRefreshToken:false,persistSession:false}
});
// Verification only. There is no processor API key here.
const stripe=new Stripe("sk_test_unused",{httpClient:Stripe.createFetchHttpClient()});
const cryptoProvider=Stripe.createSubtleCryptoProvider();
Deno.serve(async req=>{
  const reply=status=>new Response(null,{status});
  if(req.method!=="POST")return reply(405);
  const signature=req.headers.get("stripe-signature");
  if(!signature || Number(req.headers.get("content-length"))>524288)return reply(400);
  const raw=await req.text();
  if(raw.length>524288)return reply(413);
  const {data:key,error}=await db.rpc("qa_webhook_key");
  if(error || !key)return reply(503);
  let event;
  try{
    event=await stripe.webhooks.constructEventAsync(raw,signature,key,300,cryptoProvider);
  }catch{return reply(400);}
  if(event.livemode!==false || event.account)return reply(400);
  const obj=event.data.object;
  const kind=event.type;
  if(kind==="customer.created" && obj.metadata?.qa_probe!=="bvrb3r-v25")return reply(204);
  if(!["payment_intent.succeeded","payment_intent.payment_failed","charge.refunded",
    "charge.dispute.created","charge.dispute.closed","transfer.created","transfer.reversed",
    "payout.failed","payout.paid","customer.created"].includes(kind))return reply(204);
  const cents=kind==="payment_intent.succeeded"?obj.amount_received:
    kind==="charge.refunded"?obj.amount_refunded:kind==="transfer.reversed"?obj.amount_reversed:obj.amount;
  const result=await db.rpc("qa_store_event",{eid:event.id,kind,source:obj.id,cents:cents??null,
    ccy:obj.currency??null,created_sec:event.created});
  return reply(result.error?503:204);
});
