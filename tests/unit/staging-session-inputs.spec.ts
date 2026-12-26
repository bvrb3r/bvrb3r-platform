import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({createSupabaseAdminClient: () => ({rpc})}));
import { stagingInputs } from "@/lib/auth/staging-inputs";
const subject="45236710-d4ab-4530-be61-048193bad476";
const other="7c95fdcc-e672-4a88-baae-4215b0d35809";
const fixture = {
  version:1, subject, eligibility:"eligible", operatorAbsent:true, controlAbsent:true,
  profile:{id:subject,role:"client_user",primary_onboarding_role:"client",onboarding_state:"active",
    full_name:null,email:null,phone:null,phone_verified_at:"2026-01-01T00:00:00Z"},
  client:{id:other,profile_id:subject,reference_code:null}
};
beforeEach(()=>{
  rpc.mockReset();
  vi.stubEnv("VERCEL_ENV","preview");
  vi.stubEnv("VERCEL_GIT_COMMIT_REF","staging/client-first-20261221");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://xtgothygxfdiifolfxwa.supabase.co");
});
afterEach(()=>vi.unstubAllEnvs());
describe("staging session input contract",()=>{
  it.each([["VERCEL_ENV","production"],["VERCEL_GIT_COMMIT_REF","other"],["NEXT_PUBLIC_SUPABASE_URL","https://other.invalid"]])("does not run with %s changed",async (key,value)=>{
    vi.stubEnv(key,value);
    expect(await stagingInputs(subject)).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("requires a verified subject shape",async()=>{
    expect(await stagingInputs("guest-user")).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("reads only the specified subject",async()=>{
    rpc.mockResolvedValue({data:fixture});
    expect(await stagingInputs(subject)).toEqual(fixture);
    expect(rpc).toHaveBeenCalledWith("staging_session_inputs_v1",{subject_id:subject});
  });
  it.each([{operatorAbsent:false},{controlAbsent:false},{eligibility:"paused"},{eligibility:"underage"},
    {profile:{...fixture.profile,role:"shop_owner_user"}},{profile:{...fixture.profile,phone_verified_at:null}},
    {client:null},{version:2}])("falls back on nonstandard results %#",async change=>{
    rpc.mockResolvedValue({data:{...fixture,...change}});
    expect(await stagingInputs(subject)).toBeNull();
  });
  it.each([{subject:other},{profile:{...fixture.profile,id:other}},{client:{...fixture.client,profile_id:other}}])("rejects a mismatched identity %#",async change=>{
    rpc.mockResolvedValue({data:{...fixture,...change}});
    await expect(stagingInputs(subject)).rejects.toThrow("Unexpected staging subject");
  });
  it("uses canonical readers after a lookup error",async()=>{
    rpc.mockResolvedValue({data:null,error:{message:"unavailable"}});
    expect(await stagingInputs(subject)).toBeNull();
  });
});
