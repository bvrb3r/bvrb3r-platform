import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { useVerifyPhoneVerificationMutation } from "@/lib/onboarding/client";

it("does not log contact request, verification code or response data", async () => {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const input = { code: "057211", phone: "+18135550142" };
  const receipt = { email: "sandbox@example.invalid", phoneVerified: true, canContinue: true };
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  const request = vi.fn().mockResolvedValue(Response.json(receipt));
  vi.stubGlobal("fetch", request);
  try {
    const { result, unmount } = renderHook(useVerifyPhoneVerificationMutation, { wrapper });
    await act(async () => {
      expect(await result.current.mutateAsync(input)).toEqual(receipt);
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("/api/auth/phone/verify", expect.objectContaining({
      method: "POST", body: JSON.stringify(input)
    }));
    expect(log).not.toHaveBeenCalled();
    unmount();
  } finally {
    log.mockRestore();
    vi.unstubAllGlobals();
    client.clear();
  }
});
