import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/architect/reconciliation/route";

const {guard,rpc}=vi.hoisted(()=>({guard:vi.fn(),rpc:vi.fn()}));
vi.mock("@/app/api/architect/verifications/_shared",()=>({requireArchitectAdmin:guard}));
vi.mock("@/lib/supabase/admin",()=>({createSupabaseAdminClient:()=>({rpc})}));
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});
function stage(){
  vi.stubEnv("VERCEL_ENV","preview");
  vi.stubEnv("NEXT_PUBLIC_AUTH_MODE","supabase");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://xtgothygxfdiifolfxwa.supabase.co");
}
it("does not query another database, production or non-admin sessions",async()=>{
  stage();
  vi.stubEnv("VERCEL_ENV","production");
  expect((await GET()).status).toBe(404);
  stage();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","http://127.0.0.1:54321");
  expect((await GET()).status).toBe(404);
  stage();
  guard.mockResolvedValue({ok:false,response:new Response(null,{status:403})});
  expect((await GET()).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});
it("fails closed on stale or missing reports and labels fresh ledger evidence",async()=>{
  stage();
  guard.mockResolvedValue({ok:true});
  for(const data of [[],[{checked_at:"2020-01-01"}],null]){
    rpc.mockResolvedValue({data});
    expect((await GET()).status).toBe(503);
  }
  rpc.mockImplementation(async (name:string)=>name==="qa_stripe_report"
    ? {data:{matched:0,exceptions:0,issues:[]}}
    : name==="qa_refund_report" ? {data:{checked_at:new Date().toISOString(),summary:{policy:"2.6",simulationOnly:true,openReviews:1}}}
    : {data:[{checked_at:new Date().toISOString(),status:"no_activity"}]});
  const res=await GET();
  expect(res.headers.get("Cache-Control")).toContain("no-store");
  expect(await res.json()).toMatchObject({refunds:{summary:{openReviews:1,simulationOnly:true}},bankSettlementVerified:false,stripeStatus:"no_evidence",days:[{status:"no_activity"}]});
});
