import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireProfessionalAccess } from "@/lib/community/professional-access";

const { session, badges, audit } = vi.hoisted(() => ({ session: vi.fn(), badges: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/auth/identity-audit", () => ({ recordIdentityAuditEvent: audit }));
vi.mock("@/lib/config/runtime", () => ({ isDemoMode: () => false }));
vi.mock("@/lib/auth/guards", () => ({ getAuthorizedUser: session }));
vi.mock("@/lib/community/server", () => ({ community: badges }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));

describe("professional access stays tied to the current User Account", () => {
  const user = { id: "qa", role: "client_user" };
  beforeEach(() => {
    session.mockReset().mockResolvedValue(user);
    badges.mockReset();
    audit.mockReset().mockResolvedValue(true);
  });

  it.each([[false, false], [true, false], [false, true], [true, true]])(
    "gates the two departments independently for barber=%s and shop=%s", async (barber, shop) => {
      const grants = { barber, shop };
      badges.mockResolvedValue({ badges: grants });
      for (const lane of ["barber", "shop"] as const) {
        const decision = requireProfessionalAccess(lane);
        if (grants[lane]) await expect(decision).resolves.toBe(user);
        else await expect(decision).rejects.toThrow("/access-denied");
        expect(badges).toHaveBeenCalledWith(user.id);
      }
      expect(audit).toHaveBeenCalledTimes(Number(!barber) + Number(!shop));
    }
  );

  it.each(["barber", "shop"] as const)("denies stale %s access on the next request", async lane => {
    badges.mockResolvedValueOnce({ badges: { [lane]: true } })
      .mockResolvedValueOnce({ badges: { [lane]: false } })
      .mockRejectedValueOnce(new Error("offline"));
    await expect(requireProfessionalAccess(lane)).resolves.toBe(user);
    await expect(requireProfessionalAccess(lane)).rejects.toThrow("/access-denied");
    await expect(requireProfessionalAccess(lane)).rejects.toThrow("/access-denied");
    expect(audit).toHaveBeenCalledTimes(2);
    for (const [i, reason] of ["not_approved", "approval_unavailable"].entries()) {
      expect(audit).toHaveBeenNthCalledWith(i + 1, {
        actor: user, source: "server_route_guard", entityType: "professional_route",
        action: "professional_access_denied", outcome: "denied", metadata: {lane, reason}
      });
    }
  });

  it("still denies an unapproved dashboard when the audit writer returns false", async () => {
    badges.mockResolvedValue({badges: {barber: false, shop: true}});
    audit.mockResolvedValue(false);
    await expect(requireProfessionalAccess("barber")).rejects.toThrow("/access-denied");
    expect(audit).toHaveBeenCalledOnce();
    await expect(requireProfessionalAccess("shop")).resolves.toBe(user);
    expect(audit).toHaveBeenCalledOnce();
  });

  it("checks the session before looking up any approval", async () => {
    session.mockRejectedValueOnce(new Error("/login"));
    await expect(requireProfessionalAccess("shop")).rejects.toThrow("/login");
    expect(badges).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });
});
