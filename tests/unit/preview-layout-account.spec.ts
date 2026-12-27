import { beforeEach, describe, expect, it, vi } from "vitest";
import { assertPr34BillingRiskAction } from "@/lib/billing/pr34-service";

const fixture = vi.hoisted(() => ({
  read: vi.fn(), entitlement: vi.fn(), balance: vi.fn()
}));
vi.mock("@/lib/auth/staging-inputs", () => ({ stagingRead: fixture.read }));
vi.mock("@/lib/entitlements/server", () => ({resolveServerEntitlementForUser: fixture.entitlement}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({select: () => ({eq: () => ({order: fixture.balance})})})
  })
}));
const user = {id:"fixture",role:"client_user"} as const;
const request = {user,action:"booking",previewLayout:true} as const;
const read = {inputs:{subject:user.id,profile:{role:user.role}},prepared:{subject:user.id},emptyLayout:true};

describe("read-only dashboard layout", () => {
  beforeEach(()=>{
    vi.resetAllMocks();
    fixture.read.mockResolvedValue(read);
    fixture.entitlement.mockResolvedValue({profileId:user.id});
    fixture.balance.mockResolvedValue({data:[]});
  });
  it("enforces the same empty balance result without redundant network calls",async()=>{
    const local=await assertPr34BillingRiskAction(request);
    expect(fixture.entitlement).not.toHaveBeenCalled();
    expect(fixture.balance).not.toHaveBeenCalled();
    const canonical=await assertPr34BillingRiskAction({user,action:"booking"});
    expect(local).toEqual(canonical);
    expect(fixture.read).toHaveBeenCalledTimes(1);
    expect(fixture.balance).toHaveBeenCalledOnce();
  });
  it.each([null,{...read,emptyLayout:false},{...read,prepared:{subject:"another"}},
    {...read,inputs:{subject:"another",profile:{role:user.role}}}])("requires canonical reads on missing or mismatched evidence %#",async evidence=>{
    fixture.read.mockResolvedValue(evidence);
    fixture.balance.mockResolvedValue({error:{code:"XX000",message:"unavailable"}});
    await expect(assertPr34BillingRiskAction(request)).rejects.toThrow();
    expect(fixture.balance).toHaveBeenCalledOnce();
    expect(fixture.entitlement).toHaveBeenCalledOnce();
  });
  it("keeps a real outstanding balance locked",async()=>{
    fixture.read.mockResolvedValue({...read,emptyLayout:false});
    fixture.balance.mockResolvedValue({data:[{id:"test",status:"open",amount_cents:500,amount_paid_cents:0,currency:"usd"}]});
    await expect(assertPr34BillingRiskAction(request)).rejects.toMatchObject({code:"account_balance_locked"});
  });
  it("keeps a missing entitlement locked",async()=>{
    fixture.read.mockResolvedValue({...read,emptyLayout:false});
    fixture.entitlement.mockResolvedValue(null);
    await expect(assertPr34BillingRiskAction(request)).rejects.toMatchObject({code:"entitlement_unavailable"});
  });
  it("does not optimize other roles or calls without layout scope",async()=>{
    await assertPr34BillingRiskAction({...request,user:{id:"other",role:"barber_user"}});
    await assertPr34BillingRiskAction({user,action:"booking"});
    expect(fixture.read).not.toHaveBeenCalled();
    expect(fixture.balance).toHaveBeenCalledTimes(2);
  });
});
