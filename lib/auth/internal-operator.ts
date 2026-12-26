import { isDemoMode } from "@/lib/config/runtime";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { UserAccount } from "@/types/domain";

export const FULL_ARCHITECT_ACCESS_LEVELS = ["architect_prime", "operator"] as const;

export type InternalOperatorAccessLevel = "architect_prime" | "operator" | "viewer";
export type InternalOperatorAccessStatus = "active" | "suspended" | "revoked";

export type InternalOperatorAccessRecord = {
  access_level: InternalOperatorAccessLevel | string | null;
  status: InternalOperatorAccessStatus | string | null;
};

export function hasFullArchitectAccess(record?: InternalOperatorAccessRecord | null) {
  return Boolean(
    record?.status === "active"
    && FULL_ARCHITECT_ACCESS_LEVELS.includes(record.access_level as (typeof FULL_ARCHITECT_ACCESS_LEVELS)[number])
  );
}

function hasLegacyInternalIdentity(user: UserAccount) {
  return user.role === "platform_admin"
    || user.role === "architect"
    || user.primaryOnboardingRole === "platform_admin";
}

function normalizeProtectedOperatorPublicIdentity(user: UserAccount, fullArchitectAccess: boolean): UserAccount {
  if (!hasLegacyInternalIdentity(user)) {
    return user;
  }

  return {
    ...user,
    role: "client_user",
    primaryOnboardingRole: undefined,
    title: fullArchitectAccess ? "BVRB3R Architect" : "Client"
  };
}

export function applyInternalOperatorAccessRecord(
  user: UserAccount,
  record?: InternalOperatorAccessRecord | null
): UserAccount {
  const fullArchitectAccess = user.accountStatus === "active" && hasFullArchitectAccess(record);
  const normalizedUser = normalizeProtectedOperatorPublicIdentity(user, fullArchitectAccess);

  return {
    ...normalizedUser,
    platformAdmin: fullArchitectAccess
  };
}

function isLegacyDemoArchitect(user: UserAccount) {
  return user.accountStatus === "active"
    && user.role === "platform_admin"
    && user.primaryOnboardingRole === "platform_admin";
}

function failClosed(user: UserAccount): UserAccount {
  return applyInternalOperatorAccessRecord(user, null);
}

export async function applyInternalOperatorAccessOverlay(user: UserAccount): Promise<UserAccount> {
  if (isDemoMode()) {
    return {
      ...user,
      platformAdmin: isLegacyDemoArchitect(user)
    };
  }

  if (!user.id || user.id === "guest-user") {
    return failClosed(user);
  }

  return applyInternalOperatorAccessRecord(user,await readOperatorAccess(user.id));
}

// Caller must use the verified auth identity, never a request parameter.
export async function readOperatorAccess(profileId:string): Promise<InternalOperatorAccessRecord|null> {
  if(!profileId||profileId==="guest-user")return null;
  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    console.error("[auth] internal operator access lookup unavailable", {
      reason: "service_role_not_configured"
    });
    return null;
  }

  const result = await supabase
    .from("internal_operator_access")
    .select("access_level, status")
    .eq("profile_id", profileId)
    .maybeSingle();

  if (result.error) {
    console.error("[auth] internal operator access lookup failed", {
      code: result.error.code ?? "unknown"
    });
    return null;
  }

  return result.data as InternalOperatorAccessRecord | null;
}
