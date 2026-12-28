import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { ProtectedSessionBoundary } from "@/components/auth/protected-session-boundary";
import { AppProviders } from "@/components/providers/app-providers";
import { ClientCommunity } from "@/components/client-experience/client-community";

const { replace, refresh } = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
  usePathname: () => "/dashboard/client",
  useSearchParams: () => new URLSearchParams()
}));
vi.mock("@/lib/supabase/browser", () => ({ createSupabaseBrowserClient: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  sessionStorage.clear();
});

describe("Sign-out isolation in Client settings", () => {
  it.each(["503", "offline", "unusable"])("removes prior account details on %s without claiming success", async (failure) => {
    const logout = vi.fn(async () => {
      if (failure === "unusable") return new Response("{}", { status: 200 });
      if (failure === "offline") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify({
        ok: false,
        error: "LOGOUT_FAILED",
        message: "This browser was cleared. We couldn’t confirm sign-out on the server."
      }), { status: 503 });
    });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/auth/logout") return logout();
      if (url === "/api/session/health") return new Response(JSON.stringify({ health: { authenticated: true } }));
      throw new Error("Unexpected network request");
    }));

    let cache!: QueryClient;
    function CaptureCache() {
      cache = useQueryClient();
      return null;
    }
    const initial = {
      requests: {}, posts: [], events: [],
      hidden: [{ kind: "mute", id: "fixture", name: "Test Subject" }],
      badges: { barber: false, shop: false }
    };
    render(
      <AppProviders>
        <CaptureCache />
        <ProtectedSessionBoundary />
        <ClientCommunity name="QA Client" initial={initial} view="settings" />
      </AppProviders>
    );
    cache.setQueryData(["previous-client"], "fixture");
    sessionStorage.setItem("bvrb3r-private", "fixture");
    expect(screen.getByRole("button", { name: "Unmute Test Subject" })).toBeVisible();
    const button = screen.getByRole("button", { name: "Log out" });
    fireEvent.click(button);
    fireEvent.click(button);

    await screen.findByRole("alert");
    expect(screen.getByRole("heading", { name: "Sign-out unconfirmed" })).toHaveFocus();
    if (failure === "503") {
      expect(screen.getByRole("link", { name: "Return to log in" })).toHaveAttribute("href", "/login");
      expect(screen.getByRole("alert")).toHaveTextContent("Other sessions may still be active.");
    } else {
      expect(screen.getByRole("button", { name: "Retry log out" })).toBeEnabled();
    }
    expect(logout).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByText(/Unmute Test Subject/)).toBeNull();
    expect(cache.getQueryCache().getAll()).toHaveLength(0);
    expect(sessionStorage.getItem("bvrb3r-private")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Social navigation" })).toBeNull();
  });
});
