import { stagingInputs } from "@/lib/auth/staging-inputs";
import { cookies } from "next/headers";
import { cache } from "react";
import { resolveSessionIdentity, isIsolatedClientPreview } from "@/lib/auth/production-identity";
import { DEMO_SESSION_COOKIE, resolveDemoUser, isPlatformAdminUser } from "@/lib/auth/demo-auth";
import { applyInternalOperatorAccessOverlay, applyInternalOperatorAccessRecord, readOperatorAccess } from "@/lib/auth/internal-operator";
import { SIGNUP_ROLE_INTENT_COOKIE } from "@/lib/auth/signup-role-intent";
import { isDemoMode, runtimeConfig } from "@/lib/config/runtime";
import { applyPlatformAdminOverlay, getPlatformAccountStatus } from "@/lib/platform-admin/service";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UserAccount } from "@/types/domain";

const unauthenticatedUser: UserAccount = {
  id: "guest-user",
  role: "client_user",
  email: "guest@bvrb3r.local",
  password: "",
  name: "Guest",
  title: "Guest",
  locationIds: [],
  accountStatus: "profile_only"
};

// Platform controls can restrict an identity. Their default "active" status
// cannot fill in missing onboarding data or promote a partial account.
function preserveIncompleteAccount(identity: UserAccount, controlled: UserAccount): UserAccount {
  if (identity.accountStatus === "profile_only" && controlled.accountStatus === "active" &&
      !isPlatformAdminUser(controlled) && !isDemoMode()) {
    return { ...controlled, accountStatus: "profile_only" };
  }
  return controlled;
}

async function applySessionOverlays(user: UserAccount) {
  const operatorResolvedUser = await applyInternalOperatorAccessOverlay(user);
  return preserveIncompleteAccount(user, await applyPlatformAdminOverlay(operatorResolvedUser));
}

// React scopes this to one server render. Always resolve again on the next request.
const renderSession = cache(resolveServerSession);
async function readVerifiedUser() {
  const supabase = await createSupabaseServerClient();
  const result = await supabase?.auth.getUser();
  return result?.error ? null : result?.data.user;
}
const requestUser = cache(readVerifiedUser);

// Used only to start the isolated, read-only eligibility check concurrently
// with role resolution. The page must await the normal authorization guard.
export async function verifiedPreviewSubject() {
  if (!isIsolatedClientPreview() || isDemoMode()) return null;
  return (await requestUser())?.id ?? null;
}
export async function getCurrentUserFromServer() {
  return isIsolatedClientPreview() ? renderSession() : resolveServerSession();
}

async function resolveServerSession() {
  const cookieStore = await cookies();
  const selectedDemoEmail = cookieStore.get(DEMO_SESSION_COOKIE)?.value;

  if (isDemoMode()) {
    return {
      mode: "demo" as const,
      authenticated: true,
      user: await applySessionOverlays(resolveDemoUser(selectedDemoEmail, runtimeConfig.demoEmail))
    };
  }

  const authUser = isIsolatedClientPreview() ? await requestUser() : await readVerifiedUser();

  if (!authUser) {
    return {
      mode: "supabase" as const,
      authenticated: false,
      user: await applySessionOverlays(unauthenticatedUser)
    };
  }

  const identityUser = {
    id: authUser.id,
    email: authUser.email,
    phone: authUser.phone,
    email_confirmed_at: authUser.email_confirmed_at,
    phone_confirmed_at: authUser.phone_confirmed_at,
    user_metadata: authUser.user_metadata as Record<string, unknown> | undefined
  };

  const roleIntent = cookieStore.get(SIGNUP_ROLE_INTENT_COOKIE)?.value;
  if (isIsolatedClientPreview()) {
    const inputs = await stagingInputs(authUser.id);
    // The projection proves both records are absent for this user, in one
    // database snapshot. An explicit record always takes the canonical path.
    const [identity,operator,status] = await Promise.all([
      resolveSessionIdentity(identityUser,roleIntent,inputs ?? undefined),
      inputs?.operatorAbsent ? null : readOperatorAccess(authUser.id),
      inputs?.controlAbsent ? "active" as const : getPlatformAccountStatus(authUser.id)
    ]);
    if (identity.id!==authUser.id) throw new Error("Session identity changed");
    const resolved=applyInternalOperatorAccessRecord(identity,operator);
    const user: UserAccount={...resolved,accountStatus:isPlatformAdminUser(resolved)?"active":status};
    return {mode:"supabase" as const,authenticated:true,user:preserveIncompleteAccount(identity,user)};
  }
  const runtimeUser = await resolveSessionIdentity(identityUser,roleIntent);

  return {
    mode: "supabase" as const,
    authenticated: true,
    user: await applySessionOverlays(runtimeUser)
  };
}
