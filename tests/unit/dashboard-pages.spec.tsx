import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveDemoUser } from "@/lib/auth/demo-auth";

const {
  getAuthorizedUserMock,
  getClientExperienceContextMock,
  getCultureComposerPostTypeOptionsMock,
  listCultureFeedMock,
  listMyCulturePostsMock,
  redirectMock,
  resolveCultureComposerAccessMock
} = vi.hoisted(() => ({
  getAuthorizedUserMock: vi.fn(),
  getClientExperienceContextMock: vi.fn(),
  getCultureComposerPostTypeOptionsMock: vi.fn(),
  listCultureFeedMock: vi.fn(),
  listMyCulturePostsMock: vi.fn(),
  redirectMock: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
  resolveCultureComposerAccessMock: vi.fn()
}));

vi.mock("@/lib/auth/guards", () => ({
  getAuthorizedUser: getAuthorizedUserMock
}));

vi.mock("@/lib/client-experience/session", () => ({
  getClientExperienceContext: getClientExperienceContextMock
}));

vi.mock("@/lib/culture/service", () => ({
  getCultureComposerPostTypeOptions: getCultureComposerPostTypeOptionsMock,
  listCultureFeed: listCultureFeedMock,
  listMyCulturePosts: listMyCulturePostsMock,
  resolveCultureComposerAccess: resolveCultureComposerAccessMock
}));

vi.mock("@/lib/community/server",()=>({ageStatus:vi.fn().mockResolvedValue("eligible"),community:vi.fn().mockResolvedValue({badges:{barber:false,shop:false},posts:[],requests:{},events:[],hidden:[]})}));
vi.mock("next/navigation", () => ({
  redirect: redirectMock
}));

vi.mock("@/components/operations/owner-overview", () => ({
  OwnerOverview: () => (
    <div data-testid="owner-overview-stub">
      <h1>Overview</h1>
      Owner overview
    </div>
  )
}));

vi.mock("@/components/operations/owner-team-workspace", () => ({
  OwnerTeamWorkspace: () => <div data-testid="owner-team-workspace-stub">Owner team workspace</div>
}));

vi.mock("@/components/operations/owner-operations-workspace", () => ({
  OwnerOperationsWorkspace: ({ shopIds }: { shopIds: string[] }) => (
    <div data-testid="owner-operations-workspace-stub">{shopIds.filter(Boolean).join(",")}</div>
  )
}));

vi.mock("@/components/operations/manager-overview", () => ({
  ManagerOverview: ({ locationIds }: { locationIds: string[] }) => <div data-testid="manager-overview-stub">{locationIds.join(",")}</div>
}));

vi.mock("@/components/operations/front-desk-workspace", () => ({
  FrontDeskWorkspace: ({ locationIds }: { locationIds?: string[] }) => <div data-testid="front-desk-workspace-stub">{locationIds?.join(",")}</div>
}));

vi.mock("@/components/operations/barber-workspace", () => ({
  BarberWorkspace: ({ barberName }: { barberName: string }) => <div data-testid="barber-workspace-stub">{barberName}</div>
}));

vi.mock("@/components/operations/barber-schedule-workspace", () => ({
  BarberScheduleWorkspace: ({ barberName }: { barberName: string }) => <div data-testid="barber-schedule-workspace-stub">{barberName}</div>
}));

vi.mock("@/components/barber-experience/barber-calendar-screen", () => ({
  BarberCalendarScreen: ({ barberName }: { barberName: string }) => <div data-testid="barber-calendar-screen-stub">{barberName}</div>
}));

vi.mock("@/components/barber-experience/barber-checkout-screen", () => ({
  BarberCheckoutScreen: ({ barberName, initialSection }: { barberName: string; initialSection?: string }) => (
    <div data-testid="barber-checkout-screen-stub">{barberName}|{initialSection ?? "none"}</div>
  )
}));

vi.mock("@/components/barber-experience/barber-profile-screen", () => ({
  BarberProfileScreen: ({ user, initialSection }: { user: { name: string }; initialSection?: string }) => (
    <div data-testid="barber-profile-screen-stub">{user.name}|{initialSection ?? "none"}</div>
  )
}));

vi.mock("@/components/barber-experience/barber-settings-screen", () => ({
  BarberSettingsScreen: ({ user, initialSection }: { user: { name: string }; initialSection?: string }) => (
    <div data-testid="barber-more-screen-stub">{user.name}|{initialSection ?? "none"}</div>
  )
}));

vi.mock("@/components/messages/messaging-inbox-screen", () => ({
  MessagingInboxScreen: ({
    basePath,
    cultureHref,
    selectedThreadId,
    startSupportIntent,
    title
  }: {
    basePath: string;
    cultureHref?: string;
    selectedThreadId?: string;
    startSupportIntent?: boolean;
    title?: string;
  }) => (
    <div data-testid="messages-screen-stub">
      <h1>{title}</h1>
      {basePath}|{cultureHref ?? "none"}|{selectedThreadId ?? "none"}|{String(Boolean(startSupportIntent))}
    </div>
  )
}));

vi.mock("@/components/operations/client-workspace", () => ({
  ClientWorkspace: ({ clientId }: { clientId: string }) => <div data-testid="client-workspace-stub">{clientId}</div>
}));

vi.mock("@/components/client-experience/client-app-shell", () => ({
  ClientAppShell: ({ children }: { children: ReactNode }) => <div data-testid="client-app-shell-stub">{children}</div>
}));

vi.mock("@/components/client-experience/client-home-screen", () => ({
  ClientHomeScreen: ({
    isSignedInClient,
    clientId,
    displayName
  }: {
    isSignedInClient: boolean;
    clientId?: string;
    displayName: string;
  }) => (
    <div data-testid="client-home-screen-stub">
      {displayName}|{String(isSignedInClient)}|{clientId ?? "missing-client-id"}
    </div>
  )
}));

vi.mock("@/components/client-experience/client-culture-screen", () => ({
  ClientCultureScreen: ({
    surface = "client",
    feed
  }: {
    surface?: string;
    feed?: { error?: string };
  }) => <div data-testid="client-culture-screen-stub" data-error={feed?.error ?? ""}>Culture|{surface}</div>
}));

vi.mock("@/components/culture/culture-composer-screen", () => ({
  CultureComposerScreen: ({ role, blockedReason }: { role: string; blockedReason?: string | null }) => (
    <div data-testid="culture-composer-screen-stub">{role}|{blockedReason ?? "open"}</div>
  )
}));

vi.mock("@/components/client-experience/client-bookings-screen", () => ({
  ClientBookingsScreen: () => <div data-testid="client-bookings-screen-stub">Activity</div>
}));

vi.mock("@/components/auth/account-session-workspace", () => ({
  AccountSessionWorkspace: () => <div data-testid="account-session-workspace-stub">Account session</div>
}));

vi.mock("@/components/operations/owner-settings-workspace", () => ({
  OwnerSettingsWorkspace: () => <div data-testid="owner-settings-workspace-stub">Owner settings</div>
}));

import OwnerDashboardPage from "@/app/(platform)/dashboard/owner/page";
import OwnerSettingsPage from "@/app/(platform)/dashboard/owner/settings/page";
import ManagerDashboardPage from "@/app/(platform)/dashboard/manager/page";
import FrontDeskDashboardPage from "@/app/(platform)/dashboard/front-desk/page";
import BarberDashboardPage from "@/app/(platform)/dashboard/barber/page";
import BarberCalendarPage from "@/app/(platform)/dashboard/barber/calendar/page";
import BarberCheckoutPage from "@/app/(platform)/dashboard/barber/checkout/page";
import BarberCulturePage from "@/app/(platform)/dashboard/barber/culture/page";
import BarberCultureComposerPage from "@/app/(platform)/dashboard/barber/culture/new/page";
import BarberMessagesPage from "@/app/(platform)/dashboard/barber/messages/page";
import BarberMorePage from "@/app/(platform)/dashboard/barber/more/page";
import BarberProfilePage from "@/app/(platform)/dashboard/barber/profile/page";
import BarberSettingsPage from "@/app/(platform)/dashboard/barber/settings/page";
import BarberCommandPage from "@/app/(platform)/command/page";
import ClientDashboardPage from "@/app/(platform)/dashboard/client/page";
import ClientActivityDashboardPage from "@/app/(platform)/dashboard/client/activity/page";
import ClientCultureDashboardPage from "@/app/(platform)/dashboard/client/culture/page";
import ClientMessagesDashboardPage from "@/app/(platform)/dashboard/client/messages/page";
import ClientMessageThreadDashboardPage from "@/app/(platform)/dashboard/client/messages/[threadId]/page";
import OwnerCulturePage from "@/app/(platform)/dashboard/owner/culture/page";
import OwnerCultureComposerPage from "@/app/(platform)/dashboard/owner/culture/new/page";
import SettingsPage from "@/app/(platform)/settings/page";

function linksForHref(href: string) {
  return screen.getAllByRole("link").filter((link) => link.getAttribute("href") === href);
}

function expectHrefActive(href: string) {
  expect(linksForHref(href).some((link) => link.getAttribute("aria-current") === "page")).toBe(true);
}

function expectHrefNotActive(href: string) {
  expect(linksForHref(href).every((link) => link.getAttribute("aria-current") !== "page")).toBe(true);
}

describe("dashboard role pages", () => {
  beforeEach(() => {
    getAuthorizedUserMock.mockReset();
    getClientExperienceContextMock.mockReset();
    redirectMock.mockClear();
    getClientExperienceContextMock.mockResolvedValue({
      isGuest: false,
      isSignedInClient: true,
      clientId: "client-jordan",
      viewer: resolveDemoUser("client@bvrb3r.demo")
    });
    listCultureFeedMock.mockReset();
    listCultureFeedMock.mockResolvedValue({ items: [], cursor: null, hasMore: false });
    getCultureComposerPostTypeOptionsMock.mockReset();
    getCultureComposerPostTypeOptionsMock.mockReturnValue([{ label: "Fresh Cut", value: "barber_cut" }]);
    listMyCulturePostsMock.mockReset();
    listMyCulturePostsMock.mockResolvedValue({ drafts: [], pendingReview: [], published: [], archived: [] });
    resolveCultureComposerAccessMock.mockReset();
    resolveCultureComposerAccessMock.mockResolvedValue({
      canCompose: true,
      blockedReason: null,
      role: "barber",
      actorRole: "barber_user",
      authorProfileId: "user-blaze",
      barberId: "barber-blaze",
      shopId: null
    });
  });

  it("renders the owner control center for the owner route", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("owner@bvrb3r.demo"));

    render(await OwnerDashboardPage());

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["client_user","barber_user","shop_owner_user"]);
    expect(screen.getByTestId("owner-operations-workspace-stub")).toBeInTheDocument();
    expect(screen.queryByTestId("owner-team-workspace-stub")).not.toBeInTheDocument();
    expect(screen.queryByTestId("owner-overview-stub")).not.toBeInTheDocument();
  });

  it("renders the shop command center for the manager route", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("manager@bvrb3r.demo"));

    render(await ManagerDashboardPage());

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["manager"]);
    expect(screen.getByText("Shop command center")).toBeInTheDocument();
    expect(screen.getByTestId("manager-overview-stub")).toHaveTextContent("loc-ybor");
  });

  it("renders the barber-manager command center for the wave demo account", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("wave@bvrb3r.demo"));

    render(await ManagerDashboardPage());

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["manager"]);
    expect(screen.getByText("Barber manager command center")).toBeInTheDocument();
    expect(screen.getByTestId("manager-overview-stub")).toHaveTextContent("loc-ybor");
  });

  it("renders the front desk board for the front desk route", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("frontdesk@bvrb3r.demo"));

    render(await FrontDeskDashboardPage());

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["front_desk"]);
    expect(screen.getByText("Front desk live board")).toBeInTheDocument();
    expect(screen.getByTestId("front-desk-workspace-stub")).toHaveTextContent("loc-ybor");
  });

  it("renders the approved calendar-backed barber home for barber routes", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("blaze@bvrb3r.demo"));

    render(await BarberDashboardPage());

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["client_user","barber_user","shop_owner_user"]);
    expect(screen.queryByRole("heading", { name: "Home" })).not.toBeInTheDocument();
    expect(screen.queryByText("Your calendar, chair status, money posture, and next move.")).not.toBeInTheDocument();
    expect(screen.getByTestId("barber-workspace-stub")).toHaveTextContent("Blaze King");
    expect(screen.queryByTestId("barber-calendar-screen-stub")).not.toBeInTheDocument();
    expect(screen.getByTestId("shell-identity-name")).toHaveTextContent("Professional account");
    expect(screen.queryByText("Owner control center")).not.toBeInTheDocument();
  });

  it("does not render barber dashboard state for non-barber roles", async () => {
    getAuthorizedUserMock.mockRejectedValueOnce(new Error("REDIRECT:/dashboard/client"));

    await expect(BarberDashboardPage()).rejects.toThrow("REDIRECT:/dashboard/client");
    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["client_user","barber_user","shop_owner_user"]);
    expect(screen.queryByTestId("barber-workspace-stub")).not.toBeInTheDocument();
    expect(screen.queryByTestId("barber-calendar-screen-stub")).not.toBeInTheDocument();
  });

  it("protects unauthenticated barber dashboard access through the shared auth guard", async () => {
    getAuthorizedUserMock.mockRejectedValueOnce(new Error("REDIRECT:/login"));

    await expect(BarberDashboardPage()).rejects.toThrow("REDIRECT:/login");
    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["client_user","barber_user","shop_owner_user"]);
    expect(screen.queryByTestId("barber-workspace-stub")).not.toBeInTheDocument();
    expect(screen.queryByTestId("barber-calendar-screen-stub")).not.toBeInTheDocument();
  });

  it("renders the barber calendar route", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("blaze@bvrb3r.demo"));

    render(await BarberCalendarPage());

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["barber_user"]);
    expect(screen.getByRole("heading", { name: "Calendar" })).toBeInTheDocument();
    expect(screen.getByTestId("barber-calendar-screen-stub")).toHaveTextContent("Blaze King");
    expect(screen.getByTestId("shell-identity-name")).toHaveTextContent("Professional account");
  });

  it("renders the barber checkout route", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("blaze@bvrb3r.demo"));

    render(
      await BarberCheckoutPage({
        searchParams: Promise.resolve({ section: "services" })
      })
    );

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["barber_user"]);
    expect(screen.getByRole("heading", { name: "Checkout" })).toBeInTheDocument();
    expect(screen.getByTestId("barber-checkout-screen-stub")).toHaveTextContent("Blaze King|services");
  });

  it("renders the barber profile route", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("blaze@bvrb3r.demo"));

    render(
      await BarberProfilePage({
        searchParams: Promise.resolve({ section: "reviews" })
      })
    );

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["barber_user"]);
    expect(screen.queryByRole("heading", { name: "Profile" })).not.toBeInTheDocument();
    expect(screen.getByTestId("barber-profile-screen-stub")).toHaveTextContent("Blaze King|reviews");
  });

  it("renders the barber messages route", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("blaze@bvrb3r.demo"));

    render(await BarberMessagesPage());

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["barber_user"]);
    expect(screen.getAllByRole("heading", { name: "Messages" }).length).toBeGreaterThan(0);
    expect(screen.getByTestId("messages-screen-stub")).toHaveTextContent("/dashboard/barber/messages|/dashboard/barber/culture|none|false");
  });

  it("renders the barber Culture route without requiring a client role", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("blaze@bvrb3r.demo"));

    render(await BarberCulturePage());

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["barber_user"]);
    expect(listCultureFeedMock).toHaveBeenCalledWith({ role: "barber", viewerProfileId: "user-blaze" });
    expect(screen.getByTestId("client-culture-screen-stub")).toHaveTextContent("Culture|barber");
    expectHrefActive("/dashboard/barber");
    expectHrefNotActive("/dashboard/barber/messages");
  });

  it("renders the barber Culture composer route behind the barber guard", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("blaze@bvrb3r.demo"));

    render(await BarberCultureComposerPage());

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["barber_user"]);
    expect(resolveCultureComposerAccessMock).toHaveBeenCalledWith(expect.objectContaining({ id: "user-blaze" }), "barber");
    expect(listMyCulturePostsMock).toHaveBeenCalledWith(expect.objectContaining({ id: "user-blaze" }), "barber");
    expect(screen.getByTestId("culture-composer-screen-stub")).toHaveTextContent("barber|open");
    expectHrefActive("/dashboard/barber");
    expectHrefNotActive("/dashboard/barber/messages");
  });

  it("blocks client sessions from the barber Culture composer route", async () => {
    getAuthorizedUserMock.mockRejectedValueOnce(new Error("REDIRECT:/dashboard/client"));

    await expect(BarberCultureComposerPage()).rejects.toThrow("REDIRECT:/dashboard/client");
    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["barber_user"]);
    expect(resolveCultureComposerAccessMock).not.toHaveBeenCalled();
  });

  it("renders the barber more route", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("blaze@bvrb3r.demo"));

    render(
      await BarberMorePage({
        searchParams: Promise.resolve({ section: "payouts" })
      })
    );

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["barber_user"]);
    expect(screen.queryByRole("heading", { name: "More" })).not.toBeInTheDocument();
    expect(screen.getByTestId("barber-more-screen-stub")).toHaveTextContent("Blaze King|payouts");
  });

  it("redirects the barber settings route into More", async () => {
    await expect(
      BarberSettingsPage({
        searchParams: Promise.resolve({ section: "payouts" })
      })
    ).rejects.toThrow("REDIRECT:/dashboard/barber/more?section=payouts");
  });

  it("redirects the legacy barber command entry into the barber calendar", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("blaze@bvrb3r.demo"));

    await expect(BarberCommandPage()).rejects.toThrow("REDIRECT:/dashboard/barber");
  });

  it("renders the dedicated client workspace for client routes", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("client@bvrb3r.demo"));

    render(await ClientDashboardPage({searchParams:Promise.resolve({})}));

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["client_user","barber_user","shop_owner_user"]);
    expect(screen.getByRole("navigation",{name:"Social navigation"})).toBeInTheDocument();
    expect(screen.getByText("Home")).toBeInTheDocument();
    expect(screen.queryByText("Owner control center")).not.toBeInTheDocument();
  });

  it("does not render client dashboard state for non-client roles", async () => {
    getAuthorizedUserMock.mockRejectedValueOnce(new Error("REDIRECT:/dashboard/barber"));

    await expect(ClientDashboardPage({searchParams:Promise.resolve({})})).rejects.toThrow("REDIRECT:/dashboard/barber");
    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["client_user","barber_user","shop_owner_user"]);
    expect(screen.queryByTestId("client-home-screen-stub")).not.toBeInTheDocument();
  });

  it("protects unauthenticated client dashboard access through the shared auth guard", async () => {
    getAuthorizedUserMock.mockRejectedValueOnce(new Error("REDIRECT:/login"));

    await expect(ClientDashboardPage({searchParams:Promise.resolve({})})).rejects.toThrow("REDIRECT:/login");
    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["client_user","barber_user","shop_owner_user"]);
    expect(screen.queryByTestId("client-home-screen-stub")).not.toBeInTheDocument();
  });

  it("renders the client culture route", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("client@bvrb3r.demo"));

    render(await ClientCultureDashboardPage());

    expect(screen.getByTestId("client-app-shell-stub")).toBeInTheDocument();
    expect(listCultureFeedMock).toHaveBeenCalledWith({ role: "client" });
    expect(screen.getByTestId("client-culture-screen-stub")).toHaveTextContent("Culture|client");
  });

  it("surfaces client culture feed load errors instead of rendering a fake empty feed", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("client@bvrb3r.demo"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    listCultureFeedMock.mockRejectedValueOnce(new Error("shop_username column missing"));

    try {
      render(await ClientCultureDashboardPage());

      expect(screen.getByTestId("client-culture-screen-stub")).toHaveAttribute(
        "data-error",
        "Unable to load Culture feed. Try again."
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it("keeps the client activity route available by direct URL", async () => {
    render(await ClientActivityDashboardPage());

    expect(screen.getByTestId("client-app-shell-stub")).toBeInTheDocument();
    expect(screen.getByTestId("client-bookings-screen-stub")).toHaveTextContent("Activity");
  });

  it("renders the client messages route and support intent", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("client@bvrb3r.demo"));

    render(
      await ClientMessagesDashboardPage({
        searchParams: Promise.resolve({ thread: "support" })
      })
    );

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["client_user","barber_user","shop_owner_user"]);
    expect(screen.getAllByRole("heading", { name: "Messages" }).length).toBeGreaterThan(0);
    expect(screen.getByTestId("messages-screen-stub")).toHaveTextContent("/dashboard/client/messages|/dashboard/client/culture|none|true");
  });

  it("renders the client message thread route", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("client@bvrb3r.demo"));

    render(
      await ClientMessageThreadDashboardPage({
        params: Promise.resolve({ threadId: "thread-support-1" })
      })
    );

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["client_user","barber_user","shop_owner_user"]);
    expect(screen.getAllByRole("heading", { name: "Messages" }).length).toBeGreaterThan(0);
    expect(screen.getByTestId("messages-screen-stub")).toHaveTextContent("/dashboard/client/messages|/dashboard/client/culture|thread-support-1|false");
  });

  it("renders the owner Culture route without requiring a client role", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("owner@bvrb3r.demo"));

    render(await OwnerCulturePage());

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["shop_owner_user"]);
    expect(listCultureFeedMock).toHaveBeenCalledWith({ role: "owner", viewerProfileId: "user-owner" });
    expect(screen.getByTestId("client-culture-screen-stub")).toHaveTextContent("Culture|shop");
    expectHrefActive("/dashboard/owner");
    expectHrefNotActive("/dashboard/owner/messages");
  });

  it("renders the owner Culture composer route behind the owner guard", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("owner@bvrb3r.demo"));
    resolveCultureComposerAccessMock.mockResolvedValueOnce({
      canCompose: true,
      blockedReason: null,
      role: "owner",
      actorRole: "shop_owner_user",
      authorProfileId: "user-owner",
      barberId: null,
      shopId: "shop-ybor"
    });

    render(await OwnerCultureComposerPage());

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["shop_owner_user"]);
    expect(resolveCultureComposerAccessMock).toHaveBeenCalledWith(expect.objectContaining({ id: "user-owner" }), "owner");
    expect(listMyCulturePostsMock).toHaveBeenCalledWith(expect.objectContaining({ id: "user-owner" }), "owner");
    expect(screen.getByTestId("culture-composer-screen-stub")).toHaveTextContent("owner|open");
    expectHrefActive("/dashboard/owner");
    expectHrefNotActive("/dashboard/owner/messages");
  });

  it("blocks client sessions from the owner Culture composer route", async () => {
    getAuthorizedUserMock.mockRejectedValueOnce(new Error("REDIRECT:/dashboard/client"));

    await expect(OwnerCultureComposerPage()).rejects.toThrow("REDIRECT:/dashboard/client");
    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["shop_owner_user"]);
    expect(resolveCultureComposerAccessMock).not.toHaveBeenCalled();
  });

  it("renders account settings and logout surface for the canonical owner settings tab", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("owner@bvrb3r.demo"));

    render(
      await OwnerSettingsPage({
        searchParams: Promise.resolve({})
      })
    );

    expect(getAuthorizedUserMock).toHaveBeenCalledWith(["shop_owner_user"]);
    expect(screen.getByTestId("owner-settings-workspace-stub")).toBeInTheDocument();
  });

  it("redirects barber settings into the canonical barber profile settings route", async () => {
    getAuthorizedUserMock.mockResolvedValue(resolveDemoUser("blaze@bvrb3r.demo"));

    await expect(SettingsPage()).rejects.toThrow("REDIRECT:/dashboard/barber/more?section=settings");
  });
});
