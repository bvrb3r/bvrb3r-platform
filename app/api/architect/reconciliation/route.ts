import { NextResponse } from "next/server";
import { requireArchitectAdmin } from "@/app/api/architect/verifications/_shared";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export async function GET() {
  if (process.env.VERCEL_ENV === "production" ||
      process.env.NEXT_PUBLIC_AUTH_MODE !== "supabase" ||
      process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://xtgothygxfdiifolfxwa.supabase.co") {
    return new NextResponse(null, {status:404});
  }
  const access = await requireArchitectAdmin();
  if (!access.ok) return access.response;
  const headers = {"Cache-Control":"private, no-store"};
  const unavailable = () => NextResponse.json({error:"Reconciliation unavailable"}, {status:503,headers});
  try {
    const db = createSupabaseAdminClient();
    if (!db) return unavailable();
    const { data, error } = await db.rpc("qa_finance_report");
    if (error || !Array.isArray(data) || !data.length) return unavailable();
    const latest=Date.parse(data[0].checked_at);
    if (!Number.isFinite(latest) || Date.now()-latest>26*3600000 || latest>Date.now()+60000) return unavailable();
    const {data:stripe,error:stripeError}=await db.rpc("qa_stripe_report");
    if(stripeError || !stripe || !Number.isInteger(stripe.matched) || !Number.isInteger(stripe.exceptions)) return unavailable();
    const stripeStatus=stripe.exceptions>0?"review":stripe.matched>0?"matched":"no_evidence";
    const {data:refunds,error:refundError}=await db.rpc("qa_refund_report");
    const checked=Date.parse(refunds?.checked_at);
    if(refundError || refunds?.summary?.simulationOnly!==true || refunds.summary.policy!=="2.6"
      || !Number.isInteger(refunds.summary.openReviews) || !Number.isFinite(checked)
      || Date.now()-checked>26*3600000 || checked>Date.now()+60000) return unavailable();
    return NextResponse.json({refunds,stripe,stripeStatus,scope:"staging_booking_ledger",bankSettlementVerified:false,days:data},{headers});
  } catch {
    return unavailable();
  }
}
