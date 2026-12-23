import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RecoveryLinkForm } from "@/components/auth/recovery-link-form";
import { AccountPrivacyWorkspace } from "@/components/trust/account-privacy-workspace";
import { scopeFor } from "@/lib/community/model";

const { reset } = vi.hoisted(()=>({reset:vi.fn()}));
vi.mock("@/lib/supabase/browser",()=>({createSupabaseBrowserClient:()=>({auth:{resetPasswordForEmail:reset}})}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();reset.mockReset();});
function privacy(){
  render(<AccountPrivacyWorkspace initial={{demo:false,firstName:"QA",memberSince:null,visitCount:null,openBookingCount:0,
    lifecycle:{status:"active",deletionGraceEndsAt:null,canRestore:false},exports:[]}}/>);
}
const click=(name:RegExp)=>fireEvent.click(screen.getByRole("button",{name}));
describe("safe exits from account flows",()=>{
  it("opens the Culture topic in the shared feed",()=>{
    expect(scopeFor("topic",null,0,"barberculture")).toMatchObject({surface:"topic",term:"barberculture"});
  });
  it("can correct the email after requesting recovery",async()=>{
    reset.mockResolvedValue({error:null});
    render(<RecoveryLinkForm/>);
    fireEvent.change(screen.getByRole("textbox"),{target:{value:"qa@example.test"}});
    click(/send reset link/i);
    fireEvent.click(await screen.findByRole("button",{name:/another email/i}));
    expect(screen.getByRole("textbox")).toBeTruthy();
    expect(reset).toHaveBeenCalledTimes(1);
  });
  it("gives a safe retry after throttling",async()=>{
    reset.mockResolvedValue({error:{status:429}});
    render(<RecoveryLinkForm/>);
    fireEvent.change(screen.getByRole("textbox"),{target:{value:"qa@example.test"}});
    click(/send reset link/i);
    expect((await screen.findByRole("alert")).textContent).toMatch(/wait/i);
    expect(reset).toHaveBeenCalledTimes(1);
  });
  it("can leave confirmation before sending any code",()=>{
    const request=vi.fn();vi.stubGlobal("fetch",request);
    privacy();click(/delete my account/i);click(/i understand/i);click(/keep my account/i);
    expect(screen.getByRole("button",{name:/delete my account/i})).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
  });
  it("clears the confirmation and never schedules deletion on cancel",async()=>{
    const request=vi.fn().mockResolvedValue({ok:true,json:async()=>({maskedDestination:"qa"})});
    vi.stubGlobal("fetch",request);
    privacy();click(/delete my account/i);click(/i understand/i);click(/send verification code/i);
    const submit=await screen.findByRole("button",{name:/schedule deletion/i});
    expect(submit.hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText(/type delete my/i),{target:{value:"DELETE MY BVRB3R ACCOUNT"}});
    click(/keep my account/i);click(/delete my account/i);click(/i understand/i);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });
});
