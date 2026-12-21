import {afterEach,expect,it,vi} from "vitest";
import {center} from "@/app/sandbox/finance/access";
const {getUser,rpc}=vi.hoisted(()=>({getUser:vi.fn(),rpc:vi.fn()}));
vi.mock("@/lib/supabase/server",()=>({createSupabaseServerClient:async()=>({auth:{getUser}})}));
vi.mock("@/lib/supabase/admin",()=>({createSupabaseAdminClient:()=>({rpc})}));
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks();});
function stage(){
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://xtgothygxfdiifolfxwa.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_AUTH_MODE","supabase");
  vi.stubEnv("VERCEL_ENV","preview");
}
it("rejects production, other databases, anonymous sessions and forged identities",async()=>{
  stage();vi.stubEnv("VERCEL_ENV","production");
  expect((await center("barber")).error).toBeTruthy();
  stage();vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://other.supabase.co");
  expect((await center("architect")).error).toBeTruthy();
  stage();
  getUser.mockResolvedValue({data:{user:null}});
  expect((await center("architect")).error).toBeTruthy();
  expect((await center("architect",{uid:"someone"})).error).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
});
it("uses the authenticated identity exclusively and never surfaces raw errors",async()=>{
  stage();getUser.mockResolvedValue({data:{user:{id:"signed"}}});
  rpc.mockResolvedValue({error:{code:"42501",message:"private"}});
  expect((await center("architect")).error).toBe("Access denied.");
  expect(rpc).toHaveBeenCalledWith("qa_center",{p_mode:"architect",p_uid:"signed"});
});
