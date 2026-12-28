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
    clearStep("sms-request");
    clearStep("sms-wait");
    clearStep("sms");
    clearStep("inbox");
    clearStep("welcome");
  });

  it.each(["interrupted", "unacknowledged", "in flight"])("preserves the resend wait across refresh with %s delivery", async outcome => {
    if (outcome === "interrupted") send.mockRejectedValue(new Error("offline"));
    if (outcome === "unacknowledged") send.mockResolvedValue({});
    if (outcome === "in flight") send.mockImplementation(() => new Promise(() => {}));
    const screenFor = (id: string) => render(<ContactVerificationWorkspace initial={initial} accountId={id} />);
    const first = screenFor("test-a");
    fireEvent.click(screen.getByRole("button", {name:"Send code"}));
    if (outcome !== "in flight") await screen.findByLabelText("Verification code");
    first.unmount();
    const other = screenFor("test-b");
    expect(screen.getByRole("button", {name:"Send code"})).toBeEnabled();
    other.unmount();
    screenFor("test-a");
    expect(screen.getByRole("button", {name:/Resend in/})).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/confirm delivery/i);
    expect(screen.queryByText(/Code sent to/)).toBeNull();
    expect(screen.getByLabelText("Verification code")).toHaveValue("");
    expect(send).toHaveBeenCalledTimes(1);
    expect(openHome).not.toHaveBeenCalled();
  });

  it("lets a new client correct a rejected first number immediately, then verify once", async () => {
    send.mockRejectedValueOnce(Object.assign(new Error("A valid phone number is required."), {status: 400}))
      .mockResolvedValueOnce({phone: initial.phone});
    verify.mockResolvedValueOnce({phoneVerified: true, canContinue: true});
    render(<ContactVerificationWorkspace initial={{...initial, phone: ""}} accountId="test-a" />);
    const phone = screen.getByLabelText("Phone number");
    const request = screen.getByRole("button", {name: "Send code"});
    expect(request).toBeDisabled();
    fireEvent.change(phone, {target: {value: "invalid"}});
    fireEvent.click(request);
    expect(await screen.findByRole("alert")).toHaveTextContent(/valid phone number/i);
    expect(screen.getByLabelText("Phone number")).toHaveValue("invalid");
    expect(screen.queryByLabelText("Verification code")).toBeNull();
    expect(readStep("sms-request")).toBeNull();
    expect(readStep("sms")).toBeNull();
    expect(request).toBeEnabled();
    fireEvent.change(phone, {target: {value: initial.phone}});
    fireEvent.click(request);
    const code = await screen.findByLabelText("Verification code");
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith({phone: initial.phone});
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(code, {target: {value: "123456"}});
    fireEvent.click(screen.getByRole("button", {name: /verify and open/i}));
    await waitFor(() => expect(openHome).toHaveBeenCalledTimes(1));
    expect(verify).toHaveBeenCalledTimes(1);
  });

  it.each([[401, /log in/i], [403, /confirm your email/i], [429, /too many/i]] as const)(
    "does not imply a text was sent after a %i rejection", async (status, message) => {
      send.mockRejectedValueOnce(Object.assign(new Error("private diagnostics"), {status}));
      render(<ContactVerificationWorkspace initial={initial} accountId="test-a" />);
      fireEvent.click(screen.getByRole("button", {name: "Send code"}));
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(message);
      expect(alert).not.toHaveTextContent(/private diagnostics|delivery/i);
      expect(screen.queryByLabelText("Verification code")).toBeNull();
      expect(readStep("sms-request")).toBeNull();
      if (status === 401) expect(screen.getByRole("link", {name: /log in/i})).toHaveAttribute("href", "/login");
      if (status === 429) expect(screen.getByRole("button", {name: /Resend in/})).toBeDisabled();
      expect(openHome).not.toHaveBeenCalled();
    }
  );

  it("keeps first phone entry visible if SMS is explicitly unavailable", async () => {
    send.mockRejectedValueOnce(Object.assign(
      new Error("SMS verification is unavailable. Please try again later."), {status: 503}
    ));
    render(<ContactVerificationWorkspace initial={{...initial, phone: ""}} accountId="test-a" />);
    fireEvent.change(screen.getByLabelText("Phone number"), {target: {value: initial.phone}});
    fireEvent.click(screen.getByRole("button", {name: "Send code"}));
    expect(await screen.findByRole("alert")).toHaveTextContent(/unavailable/i);
    expect(screen.getByLabelText("Phone number")).toHaveValue(initial.phone);
    expect(screen.queryByLabelText("Verification code")).toBeNull();
    expect(readStep("sms-request")).toBeNull();
    expect(openHome).not.toHaveBeenCalled();
  });

  it("keeps the rate limit across reload without sending again or claiming delivery", () => {
    rememberStep("sms-wait", "test-a");
    render(<ContactVerificationWorkspace initial={initial} accountId="test-a" />);
    expect(screen.getByRole("button", {name: /Resend in/})).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/too many/i);
    expect(screen.queryByLabelText("Verification code")).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it("preserves an acknowledged send when editing is abandoned by refresh", async () => {
    send.mockResolvedValue({phone: initial.phone});
    const first = render(<ContactVerificationWorkspace initial={initial} accountId="test-a" />);
    fireEvent.click(screen.getByRole("button", {name: "Send code"}));
    await screen.findByText(/Code sent to/);
    fireEvent.click(screen.getByRole("button", {name: "Change number"}));
    fireEvent.change(screen.getByLabelText("Phone number"), {target: {value: "unsaved"}});
    first.unmount();
    render(<ContactVerificationWorkspace initial={initial} accountId="test-a" />);
    expect(screen.getByRole("button", {name: /Resend in/})).toBeDisabled();
    expect(screen.getByLabelText("Verification code")).toHaveValue("");
    expect(screen.getByText(/Code sent to/)).toHaveTextContent(initial.phone.slice(-4));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not direct someone to a missing code field after reload with no saved phone", () => {
    rememberStep("sms-request", "test-a");
    render(<ContactVerificationWorkspace initial={{...initial, phone: ""}} accountId="test-a" />);
    expect(screen.getByRole("alert")).toHaveTextContent(/number again/i);
    expect(screen.getByRole("alert")).not.toHaveTextContent(/enter it below/i);
    expect(screen.getByLabelText("Phone number")).toBeEnabled();
    expect(screen.getByRole("button", {name: /Resend in/})).toBeDisabled();
    expect(send).not.toHaveBeenCalled();
  });

  it("expires an unconfirmed send after the wait without resending or claiming delivery", () => {
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      rememberStep("sms-request", "test-a");
      clock.mockReturnValue(now + 60_000);
      render(<ContactVerificationWorkspace initial={initial} accountId="test-a" />);
      expect(screen.getByRole("button", {name:"Send code"})).toBeEnabled();
      expect(readStep("sms-request")).toBeNull();
      expect(screen.queryByText(/Code sent to/)).toBeNull();
      expect(send).not.toHaveBeenCalled();
    } finally {
      clock.mockRestore();
    }
  });

  it("replaces the pending hint with one acknowledged send on success", async () => {
    send.mockResolvedValue({phone: initial.phone});
    const first = render(<ContactVerificationWorkspace initial={initial} accountId="test-a" />);
    fireEvent.click(screen.getByRole("button", {name:"Send code"}));
    await screen.findByText(/Code sent to/);
    expect(readStep("sms-request")).toBeNull();
    first.unmount();
    render(<ContactVerificationWorkspace initial={initial} accountId="test-a" />);
    expect(screen.getByRole("button", {name:/Resend in/})).toBeDisabled();
    expect(screen.getByText(/Code sent to/)).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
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
