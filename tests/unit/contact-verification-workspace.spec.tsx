import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
