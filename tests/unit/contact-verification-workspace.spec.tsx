import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { rememberStep, readStep, clearStep, passwordHint } from "@/components/auth/signup-progress-state";
import { ContactVerificationWorkspace } from "@/components/auth/contact-verification-workspace";

const { send, verify, update, openHome } = vi.hoisted(() => ({
  send: vi.fn(), verify: vi.fn(), update: vi.fn(), openHome: vi.fn()
}));
vi.mock("@/components/auth/open-after-verification", () => ({ openAfterVerification: openHome }));
vi.mock("@/lib/supabase/browser", () => ({ createSupabaseBrowserClient: () => null }));
vi.mock("@/lib/onboarding/client", () => ({
  useUpdateContactVerificationMutation: () => ({ mutateAsync: update, isPending: false }),
  useSendPhoneVerificationMutation: () => ({ mutateAsync: send, isPending: false }),
  useVerifyPhoneVerificationMutation: () => ({ mutateAsync: verify, isPending: false })
}));

const initial = {
  fullName: "Maya Lane", email: "maya@example.invalid", phone: "+18135550122",
  emailVerified: true, phoneVerified: false
};
describe("sequential contact verification", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("keeps phone controls hidden until email confirmation", () => {
    render(<ContactVerificationWorkspace initial={{ ...initial, emailVerified: false }} />);
    expect(screen.getByRole("heading").textContent).toBe("Confirm your email");
    expect(screen.getByText("Step 2 of 3 · Email")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Log in to continue" }).getAttribute("href")).toBe("/login");
    expect(screen.queryByRole("button", { name: /send code/i })).toBeNull();
    expect(screen.queryByText(/0122/)).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it("sends once, supports SMS autofill and advances immediately on success", async () => {
    send.mockResolvedValue({ phone: initial.phone });
    verify.mockResolvedValue({ phoneVerified: true, canContinue: true });
    render(<ContactVerificationWorkspace initial={initial} />);
    expect(screen.getByRole("heading").textContent).toBe("Verify your phone");
    expect(screen.queryByText(initial.email)).toBeNull();
    expect(send).not.toHaveBeenCalled();
    const request = screen.getByRole("button", { name: "Send code" });
    fireEvent.click(request);
    fireEvent.click(request);
    const input = await screen.findByLabelText("Verification code");
    expect(screen.getByText("Step 3 of 3 · Phone")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(input.getAttribute("autocomplete")).toBe("one-time-code");
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ phone: initial.phone });
    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /verify and open home/i }));
    await waitFor(() => expect(openHome).toHaveBeenCalledTimes(1));
    expect(verify).toHaveBeenCalledWith({ code: "123456", phone: initial.phone });
    expect(update).not.toHaveBeenCalled();
  });

  it("accepts an existing code after reload and stays on phone after rejection", async () => {
    verify.mockResolvedValue({ phoneVerified: false, canContinue: false });
    render(<ContactVerificationWorkspace initial={initial} />);
    fireEvent.click(screen.getByRole("button", { name: /already have a code/i }));
    fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: /verify and open home/i }));
    await screen.findByRole("alert");
    expect(send).not.toHaveBeenCalled();
    expect(openHome).not.toHaveBeenCalled();
  });
});

describe("signup continuity", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    clearStep("sms");
    clearStep("inbox");
    clearStep("welcome");
  });

  it("only restores a code entry for the matching account and never requests another text", async () => {
    rememberStep("sms", "test-a");
    const previous = render(<ContactVerificationWorkspace initial={initial} accountId="test-b" />);
    expect(screen.queryByLabelText("Verification code")).toBeNull();
    previous.unmount();
    render(<ContactVerificationWorkspace initial={initial} accountId="test-a" />);
    const input = await screen.findByLabelText("Verification code");
    expect((input as HTMLInputElement).value).toBe("");
    expect(send).not.toHaveBeenCalled();
    expect(openHome).not.toHaveBeenCalled();
  });

  it("sets the welcome marker only after a verified response and clears the pending steps", async () => {
    rememberStep("sms", "test-a");
    rememberStep("inbox", initial.email);
    verify.mockResolvedValue({phoneVerified:true, canContinue:true});
    render(<ContactVerificationWorkspace initial={initial} accountId="test-a" />);
    const input = await screen.findByLabelText("Verification code");
    expect(readStep("welcome")).toBeNull();
    fireEvent.change(input, {target:{value:"222222"}});
    fireEvent.click(screen.getByRole("button", {name:/verify and open home/i}));
    await waitFor(() => expect(openHome).toHaveBeenCalledTimes(1));
    expect(readStep("welcome")?.value).toBe("test-a");
    expect(readStep("sms")).toBeNull();
    expect(readStep("inbox")).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it("expires stale inbox hints and lets users discard the pending step", () => {
    rememberStep("inbox", initial.email);
    expect(readStep("inbox")?.value).toBe(initial.email);
    clearStep("inbox");
    expect(readStep("inbox")).toBeNull();
    const clock = vi.spyOn(Date, "now");
    try {
      clock.mockReturnValue(100);
      rememberStep("inbox", initial.email);
      clock.mockReturnValue(1800101);
      expect(readStep("inbox")).toBeNull();
    } finally { clock.mockRestore(); }
  });

  it("explains the minimum password length as the user types", () => {
    expect(passwordHint(0)).toContain("8 characters");
    expect(passwordHint(7)).toContain("1 more character");
    expect(passwordHint(8)).toContain("Minimum length met");
  });

  it("keeps code entry available after saving a missing name and an interrupted delivery",async()=>{
    update.mockResolvedValue({canContinue:false});
    send.mockRejectedValue(new Error("offline"));
    render(<ContactVerificationWorkspace initial={{...initial,fullName:""}}/>);
    fireEvent.change(screen.getByLabelText("First name"),{target:{value:"Test"}});
    fireEvent.change(screen.getByLabelText("Last name"),{target:{value:"Pilot"}});
    fireEvent.click(screen.getByRole("button",{name:"Send code"}));
    expect(await screen.findByLabelText("Verification code")).toBeEnabled();
    expect(send).toHaveBeenCalledTimes(1);
    expect(openHome).not.toHaveBeenCalled();
  });
  it("does not mark signup complete from partial confirmation",async()=>{
    verify.mockResolvedValue({phoneVerified:true,canContinue:false});
    render(<ContactVerificationWorkspace accountId="test-user" initial={initial}/>);
    fireEvent.click(screen.getByRole("button",{name:/already have a code/i}));
    const input=screen.getByLabelText("Verification code");
    fireEvent.change(input,{target:{value:"abcd"}});
    expect(screen.getByRole("button",{name:/verify and open/i})).toBeDisabled();
    fireEvent.change(input,{target:{value:"123456"}});
    fireEvent.click(screen.getByRole("button",{name:/verify and open/i}));
    expect(await screen.findByRole("alert")).toHaveTextContent("Reload");
    expect(openHome).not.toHaveBeenCalled();
    expect(readStep("welcome")).toBeNull();
  });
});
