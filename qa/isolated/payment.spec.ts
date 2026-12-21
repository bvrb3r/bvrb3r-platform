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
  const payment = await db.from("payments").insert({
    appointment_id:appt!.id,barber_id:appt!.barber_id,client_id:appt!.client_id,
    amount:55,currency:"usd",provider:"stripe",provider_payment_intent_id:intent,
    payment_type:"booking",type:"booking",status:"pending",payment_status:"pending"
  }).select("id").single();
  expect(payment.error).toBeNull();
  const charge = "ch_qa_"+randomUUID();
  const balance = "txn_qa_"+randomUUID();
  retrieve.mockResolvedValue({id:intent,latest_charge:{id:charge,balance_transaction:{
    id:balance,amount:5500,fee:190,net:5310,currency:"usd",source:charge
  }}});
  const event = {id:"evt_qa_"+randomUUID(),object:"event",livemode:false,
    type:"payment_intent.succeeded",created:Math.floor(Date.now()/1000),
    data:{object:{object:"payment_intent",id:intent,amount_received:5500,currency:"usd",status:"succeeded",latest_charge:charge}}};
  const send = (body:unknown) => {
    const payload=JSON.stringify(body);
    return processStripePlatformWebhook(payload,stripe.webhooks.generateTestHeaderString({payload,secret}));
  };
  for (const duplicate of [false,true]) {
    expect(await send(event)).toMatchObject({duplicate,status:"processed"});
  }
  expect(retrieve).toHaveBeenCalledTimes(1);
  const paid=await db.from("payments").select("appointment_id,payment_status,paid_at").eq("id",payment.data!.id).single();
  expect(paid.data).toMatchObject({appointment_id:appt!.id,payment_status:"captured",paid_at:expect.any(String)});
  const route=await db.from("payment_routing_records").select("*").eq("payment_id",payment.data!.id).single();
  expect(route.error).toBeNull();
  expect(route.data).toMatchObject({provider_gross_amount:55,provider_fee_amount:1.9,provider_net_amount:53.1,
    processor_charge_id:charge,processor_balance_transaction_id:balance});
  expect(["paid_out","ready_for_payout"]).not.toContain(route.data.money_routing_status);
  const payouts=await db.from("payout_executions").select("id").eq("payment_id",payment.data!.id);
  expect(payouts.data).toEqual([]);
},30000);
