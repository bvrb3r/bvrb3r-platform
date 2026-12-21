import { RotateCcw, ShieldCheck, UserRound } from "lucide-react";
import { LogoutButton } from "@/components/auth/logout-button";
import { Card } from "@/components/ui/card";
import { getDefaultRouteForUser, getUserRoleLabel } from "@/lib/auth/demo-auth";
import type { UserAccount } from "@/types/domain";

export function AccountSessionWorkspace({ user }: { user: UserAccount }) {
  const personal = ["client","barber","shop_owner"].includes(user.primaryOnboardingRole??"") ||
    ["client_user","shop_owner_user","barber_user","client","barber","owner"].includes(user.role);
  const roleLabel = personal ? "User Account" : getUserRoleLabel(user);
  const resumePath = personal ? "Home" : getDefaultRouteForUser(user);

  return (
    <Card className="rounded-[32px] border border-[#c4f24e]/16 bg-[linear-gradient(135deg,rgba(196, 242, 78,0.10),rgba(8,8,8,0.98))] p-6" data-testid="account-session-workspace">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-3xl">
          <p className="surface-label text-[#e4f9b8]">Account session</p>
          <h3 className="mt-3 text-3xl font-semibold sm:text-4xl" data-display="true">Sign out safely, resume cleanly.</h3>
          <p className="mt-4 text-sm leading-7 text-white/64">
            Signing out keeps your profile, saved posts and professional access intact.
          </p>
        </div>
        <div className="w-full rounded-[26px] border border-white/8 bg-black/25 p-4 lg:max-w-sm">
          <LogoutButton />
          <p className="mt-3 text-xs leading-5 text-white/48">
            After logout, protected dashboards require a fresh authenticated session.
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-3">
        <div className="rounded-[24px] border border-white/8 bg-black/22 p-4">
          <div className="inline-flex items-center gap-2 text-sm text-white/78">
            <UserRound className="h-4 w-4 text-[#d9f985]" />
            Signed in as
          </div>
          <p className="mt-3 text-lg font-semibold text-white">{user.name}</p>
          <p className="mt-2 text-sm text-white/58">{user.email}</p>
        </div>
        <div className="rounded-[24px] border border-white/8 bg-black/22 p-4">
          <div className="inline-flex items-center gap-2 text-sm text-white/78">
            <ShieldCheck className="h-4 w-4 text-[#e4f9b8]" />
            Account type
          </div>
          <p className="mt-3 text-lg font-semibold text-white">{roleLabel}</p>
          <p className="mt-2 text-sm text-white/58">
            {personal ? "Professional access is managed in Settings." : "Staff workspace"}
          </p>
        </div>
        <div className="rounded-[24px] border border-white/8 bg-black/22 p-4">
          <div className="inline-flex items-center gap-2 text-sm text-white/78">
            <RotateCcw className="h-4 w-4 text-[#d9f985]" />
            After sign-in
          </div>
          <p className="mt-3 text-lg font-semibold text-white">{resumePath}</p>
          <p className="mt-2 text-sm text-white/58">{personal ? "Open your feed and use your approved badges to switch workspaces." : "Return to your assigned workspace."}</p>
        </div>
      </div>
    </Card>
  );
}
