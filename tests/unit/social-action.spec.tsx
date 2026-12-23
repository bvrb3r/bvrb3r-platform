import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SocialAction } from "@/components/client-experience/social-action";

describe("immediate pending feedback", () => {
  it("acknowledges a tap while the action is queued, prevents duplicate submissions, and restores retry", async () => {
    let resolve!: (value: boolean) => void;
    const action = vi.fn(() => new Promise<boolean>(done => { resolve = done; }));
    render(<SocialAction action={action} pendingLabel="Following…">Follow</SocialAction>);
    fireEvent.click(screen.getByRole("button", { name: "Follow" }));
    const pending = screen.getByRole("button", { name: "Following…" });
    expect(pending).toBeDisabled();
    expect(pending).toHaveAttribute("aria-busy", "true");
    fireEvent.click(pending);
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => resolve(false));
    expect(screen.getByRole("button", { name: "Follow" })).toBeEnabled();
  });
});
