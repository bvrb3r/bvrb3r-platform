import { execFileSync } from "node:child_process";
import { SandboxLedger } from "./funded-checkout";
import { reconcileBatch } from "./reconcile";
import { authorizeSandboxBooking } from "../../lib/fintech/booking-quote";
import { expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { randomUUID } from "node:crypto";

const { retrieve } = vi.hoisted(() => ({ retrieve: vi.fn() }));
vi.mock("@/lib/stripe/connect", async (original) => ({
  ...await original<typeof import("@/lib/stripe/connect")>(),
  retrieveStripePaymentIntentSettlement: retrieve
}));

it.skipIf(process.env.ISOLATED_STRIPE_REHEARSAL !== "1")("reconciles a signed booking capture once and holds payout until completion", async () => {
  const url = "http://127.0.0.1:54321";
  expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe(url);
  const closeBooks = () => {
    const output=execFileSync("psql",["-h","127.0.0.1","-p","54322","-U","postgres","-d","postgres","-XAtq","-v","ON_ERROR_STOP=1"],{
      encoding:"utf8",env:{NODE_ENV:"test",PGPASSWORD:"postgres"},
      input:`select qa_finance.close_books((now() at time zone 'America/New_York')::date);
      set role service_role;
      select public.qa_finance_report()->0;`
    });
    return JSON.parse(output.trim());
  };
  expect(closeBooks()).toMatchObject({status:"no_activity",payments:0});
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const db = createClient(url, key, {auth:{persistSession:false,autoRefreshToken:false}});
  const secret = "whsec_" + randomUUID();
  const testKey = "sk_test_" + randomUUID();
  vi.stubEnv("STRIPE_SECRET_KEY", testKey);
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
  const { processStripePlatformWebhook } = await import("@/lib/fintech/service");
  const stripe = new Stripe(testKey);
  const {data:appt,error} = await db.from("appointments").select("id,barber_id,client_id").single();
  expect(error).toBeNull();
  const intent = "pi_qa_" + randomUUID();
  const ledger = new SandboxLedger();
  const owner = appt!.barber_id;
  const month = "2026-12";
  const windowId = "week-3";
  ledger.fund("qa-subscription",owner,month,2300,"settled");
  const funded = ledger.checkout(intent,owner,month,windowId,5500,700,290);
  expect(funded).toMatchObject({covered:225,contribution:120,barber:6200});
  const quote = authorizeSandboxBooking(5500, 700);
  expect(funded.total).toBe(quote.total);
  expect(quote).toMatchObject({fee:407,total:6607,barber:6200,card:222});
  vi.stubEnv("QA_BOOKING_QUOTE",JSON.stringify({intent,service:quote.service,tip:quote.tip}));
  const payment = await db.from("payments").insert({
    appointment_id:appt!.id,barber_id:appt!.barber_id,client_id:appt!.client_id,
    amount:funded.total/100,currency:"usd",provider:"stripe",provider_payment_intent_id:intent,
    payment_type:"booking",type:"booking",status:"pending",payment_status:"pending"
  }).select("id").single();
  expect(payment.error).toBeNull();
  const charge = "ch_qa_"+randomUUID();
  const balance = "txn_qa_"+randomUUID();
  retrieve.mockResolvedValue({id:intent,latest_charge:{id:charge,balance_transaction:{
    id:balance,amount:6607,fee:222,net:6385,currency:"usd",source:charge
  }}});
  const event = {id:"evt_qa_"+randomUUID(),object:"event",livemode:false,
    type:"payment_intent.succeeded",created:Math.floor(Date.now()/1000),
    data:{object:{object:"payment_intent",metadata:{},id:intent,amount_received:6607,currency:"usd",status:"succeeded",latest_charge:charge}}};
  const send = (body:unknown) => {
    const payload=JSON.stringify(body);
    return processStripePlatformWebhook(payload,stripe.webhooks.generateTestHeaderString({payload,secret}));
  };
  await expect(send({...event,id:"evt_bad_"+randomUUID(),data:{object:{
    ...event.data.object,amount_received:6606
  }}})).rejects.toMatchObject({status:409});
  const untouched=await db.from("payments").select("payment_status").eq("id",payment.data!.id).single();
  expect(untouched.data?.payment_status).toBe("pending");
  for (const duplicate of [false,true]) {
    expect(await send(event)).toMatchObject({duplicate,status:"processed"});
  }
  expect(retrieve).toHaveBeenCalledTimes(1);
  const paid=await db.from("payments").select("appointment_id,payment_status,paid_at").eq("id",payment.data!.id).single();
  expect(paid.data).toMatchObject({appointment_id:appt!.id,payment_status:"captured",paid_at:expect.any(String)});
  const route=await db.from("payment_routing_records").select("*").eq("payment_id",payment.data!.id).single();
  expect(route.error).toBeNull();
  expect(route.data).toMatchObject({provider_gross_amount:66.07,provider_fee_amount:2.22,provider_net_amount:63.85,
    service_amount:55,tip_amount:7,platform_fee_amount:4.07,barber_payout_amount:62,
    processor_charge_id:charge,processor_balance_transaction_id:balance,last_reconciled_at:expect.any(String)});
  expect(["paid_out","ready_for_payout"]).not.toContain(route.data.money_routing_status);
  const payouts=await db.from("payout_executions").select("id").eq("payment_id",payment.data!.id);
  expect(payouts.data).toEqual([]);

  // Simulate completion and a submitted transfer. No Stripe payout API is called.
  const completed=await db.from("appointments").update({status:"completed",completed_at:new Date().toISOString()}).eq("id",appt!.id);
  expect(completed.error).toBeNull();
  const amount=Number(route.data.barber_payout_amount);
  expect(amount).toBe(62);
  const transferId="tr_qa_"+randomUUID();
  const destination="acct_QAIsolatedFixture";
  const account=await db.from("connected_accounts").select("id").eq("subject_type","barber")
    .eq("barber_id",appt!.barber_id).eq("provider","stripe_connect").single();
  expect(account.error).toBeNull();
  const binding=await db.rpc("register_connected_account_provider_binding",{
    p_connected_account_id:account.data!.id,p_provider_account_id:destination,
    p_provider_environment:"test",p_binding_generation:0
  });
  expect(binding.error).toBeNull();
  const ready=await db.from("connected_accounts").update({
    onboarding_status:"verified",payout_readiness_status:"ready",legal_readiness_status:"accepted",
    tax_readiness_status:"verified",charges_enabled:true,payouts_enabled:true
  }).eq("id",account.data!.id);
  expect(ready.error).toBeNull();
  const authorized=await db.from("payment_routing_records").update({
    payout_readiness_status:"ready",money_routing_status:"ready_for_payout",blocked_reason:null
  }).eq("id",route.data.id);
  expect(authorized.error).toBeNull();
  const execution=await db.from("payout_executions").insert({
    payment_id:payment.data!.id,appointment_id:appt!.id,routing_record_id:route.data.id,
    target_connected_account_id:account.data!.id,execution_type:"transfer",target_subject_type:"barber",target_provider_account_id:destination,
    processor_transfer_id:transferId,idempotency_key:randomUUID(),currency:"usd",amount,net_transfer_amount:amount
  }).select("id").single();
  expect(execution.error).toBeNull();
  expect(closeBooks().status).toBe("review");
  const transfer={...event,id:"evt_tr_"+randomUUID(),type:"transfer.created",data:{object:{
    id:transferId,object:"transfer",destination,amount:Math.round(amount*100),currency:"usd",amount_reversed:0
  }}};
  await expect(send({...transfer,id:"evt_wrong_"+randomUUID(),data:{object:{
    ...transfer.data.object,destination:"acct_other"
  }}})).rejects.toMatchObject({status:409});
  for(const duplicate of [false,true]){
    expect(await send(transfer)).toMatchObject({duplicate,status:"processed"});
  }
  const settled=await db.from("payout_executions").select("execution_status,reconciliation_status,processor_transfer_id,net_transfer_amount").eq("payment_id",payment.data!.id);
  expect(settled.data).toEqual([{execution_status:"executed",reconciliation_status:"settled",processor_transfer_id:transferId,net_transfer_amount:62}]);
  const result=await db.from("payment_routing_records").select("reconciliation_status,money_routing_status").eq("id",route.data.id).single();
  expect(result.data).toEqual({reconciliation_status:"settled",money_routing_status:"paid_out"});

  for (let attempt=0;attempt<2;attempt++){
    expect(closeBooks()).toMatchObject({status:"balanced",payments:1,gross_cents:6607,exceptions:{}});
  }
  const cents=(value: number)=>Math.round(Number(value)*100);
  const batch=reconcileBatch([{payment:payment.data!.id,quote}],[{
    payment:route.data.payment_id,balanceId:route.data.processor_balance_transaction_id,
    transferId:settled.data![0].processor_transfer_id,currency:route.data.currency.toLowerCase(),
    gross:cents(route.data.provider_gross_amount),fee:cents(route.data.provider_fee_amount),
    net:cents(route.data.provider_net_amount),transferred:cents(settled.data![0].net_transfer_amount),
    refunded:cents(route.data.refunded_amount),reversed:transfer.data.object.amount_reversed,disputed:false
  }]);
  expect(batch).toEqual({issues:[],projected:117,reconciled:117});

  ledger.verify(intent,cents(route.data.provider_gross_amount),cents(route.data.provider_fee_amount),true);
  expect(ledger.batch(owner,month,windowId)).toEqual({created:true,cents:6200});
  expect(ledger.batch(owner,month,windowId)).toEqual({created:false,cents:6200});
  const reversal={...transfer,id:"evt_rev_"+randomUUID(),type:"transfer.reversed",
    data:{object:{...transfer.data.object,amount_reversed:1}}};
  for(const duplicate of [false,true]){
    expect(await send(reversal)).toMatchObject({duplicate,status:"processed"});
  }
  await send({...transfer,id:"evt_old_"+randomUUID(),type:"transfer.updated"});
  const held=await db.from("payment_routing_records").select("reconciliation_status,money_routing_status")
    .eq("id",route.data.id).single();
  expect(held.data).toEqual({reconciliation_status:"manual_review",money_routing_status:"manual_review"});
  const rows=await db.from("payout_executions").select("reconciliation_status").eq("payment_id",payment.data!.id);
  expect(rows.data).toEqual([{reconciliation_status:"manual_review"}]);
  ledger.verify(intent,funded.total,funded.card,true,held.data?.money_routing_status==="manual_review");
  expect(ledger.report(owner,month)).toMatchObject({alerts:1,spent:225,barber:6200});
  expect(()=>ledger.batch(owner,month,windowId)).toThrow("batch held");
  expect(closeBooks()).toMatchObject({status:"review",payments:1,exceptions:{[payment.data!.id]:"payment_exception"}});
  ledger.close();
},30000);
