import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getCurrentUserFromServerMock,
  resolvePostAuthDestinationMock,
  getClientExperienceContextMock,
  replaceMock,
  redirectMock
} = vi.hoisted(() => ({
  getCurrentUserFromServerMock: vi.fn(),
  resolvePostAuthDestinationMock: vi.fn(),
  getClientExperienceContextMock: vi.fn(),
  replaceMock: vi.fn(),
  redirectMock: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  })
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
  useRouter: () => ({
    replace: replaceMock
  })
}));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUserFromServer: getCurrentUserFromServerMock
}));

vi.mock("@/lib/onboarding/service", () => ({
  resolvePostAuthDestination: resolvePostAuthDestinationMock
}));

vi.mock("@/lib/client-experience/session", () => ({
  getClientExperienceContext: getClientExperienceContextMock
}));

vi.mock("@/components/marketing/hero-section", () => ({
  HeroSection: () => <div data-testid="hero-section-stub">Hero</div>
}));

vi.mock("@/components/marketing/feature-grid", () => ({
  FeatureGrid: () => <div data-testid="feature-grid-stub">Features</div>
}));

vi.mock("@/components/client-experience/client-app-shell", () => ({
  ClientAppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="client-app-shell-stub">{children}</div>
}));

vi.mock("@/components/client-experience/client-home-screen", () => ({
  ClientHomeScreen: ({ displayName }: { displayName: string }) => <div data-testid="client-home-screen-stub">{displayName}</div>
}));

import HomePage from "@/app/page";
import HomeRoutePage from "@/app/home/page";

describe("public home routing", () => {
  beforeEach(() => {
    getCurrentUserFromServerMock.mockReset();
    resolvePostAuthDestinationMock.mockReset();
    getClientExperienceContextMock.mockReset();
    replaceMock.mockReset();
    redirectMock.mockClear();
  });

  it("redirects authenticated Supabase users away from the public root", async () => {
    getCurrentUserFromServerMock.mockResolvedValue({
      mode: "supabase",
      authenticated: true,
      user: {
        id: "auth-user-1",
        role: "client",
        email: "fresh@bvrb3r.app",
        password: "",
        name: "Fresh User",
        title: "Client",
        locationIds: [],
        accountStatus: "profile_only"
      }
    });
    resolvePostAuthDestinationMock.mockResolvedValue("/role-select");

    await expect(HomePage({ searchParams: Promise.resolve({}) })).rejects.toThrow("REDIRECT:/role-select");
    expect(resolvePostAuthDestinationMock).toHaveBeenCalled();
  });

  it("routes OAuth code returns on the public root into the canonical callback", async () => {
    await expect(
      HomePage({
        searchParams: Promise.resolve({
          code: "oauth-code"
        })
      })
    ).rejects.toThrow("REDIRECT:/auth/callback?code=oauth-code");
    expect(getCurrentUserFromServerMock).not.toHaveBeenCalled();
  });

  it("offers one social signup to visitors with secondary guest and booking paths", async () => {
    getCurrentUserFromServerMock.mockResolvedValue({
      mode: "supabase",
      authenticated: false,
      user: {
        id: "guest-user",
        role: "client",
        email: "guest@bvrb3r.local",
        password: "",
        name: "Guest",
        title: "Guest",
        locationIds: []
      }
    });

    render(await HomePage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("heading", {level: 1})).toHaveTextContent("Stay for the culture.");
    expect(screen.getByRole("link", {name: "Create account"})).toHaveAttribute("href", "/signup");
    expect(screen.getByRole("link", {name: "Log in"})).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", {name: "Browse as guest"})).toHaveAttribute("href", "/discover?entry=guest");
    expect(screen.getByRole("link", {name: "Book a cut"})).toHaveAttribute("href", "/booking/new");
    expect(screen.queryByText(/I'm a barber/i)).toBeNull();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  });

  it("redirects authenticated Supabase users away from the public client home shell", async () => {
    getCurrentUserFromServerMock.mockResolvedValue({
      mode: "supabase",
      authenticated: true,
      user: {
        id: "auth-user-2",
        role: "client",
        email: "fresh@bvrb3r.app",
        password: "",
        name: "Fresh User",
        title: "Client",
        locationIds: [],
        accountStatus: "profile_only"
      }
    });
    resolvePostAuthDestinationMock.mockResolvedValue("/verify-contact");

    await expect(HomeRoutePage({ searchParams: Promise.resolve({}) })).rejects.toThrow("REDIRECT:/verify-contact");
    expect(getClientExperienceContextMock).not.toHaveBeenCalled();
  });

  it("routes OAuth code returns on /home into the canonical callback", async () => {
    await expect(
      HomeRoutePage({
        searchParams: Promise.resolve({
          code: "home-oauth-code"
        })
      })
    ).rejects.toThrow("REDIRECT:/auth/callback?code=home-oauth-code");
    expect(getClientExperienceContextMock).not.toHaveBeenCalled();
  });
});
