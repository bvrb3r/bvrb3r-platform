import { createSupabaseServerClient } from "@/lib/supabase/server";
import { findDemoUserByEmail } from "@/lib/auth/demo-auth";
import { isDemoMode, runtimeConfig } from "@/lib/config/runtime";
import type { Role } from "@/types/domain";

export type SessionHealthSummary = {
  mode: "demo" | "supabase";
  authenticated: boolean;
  email?: string;
  role?: Role;
  loginPath: string;
  reason?: "demo_mode" | "authenticated" | "missing_session";
};

export async function readSessionHealthFromServer(): Promise<SessionHealthSummary> {
  if (isDemoMode()) {
    return {
      mode: "demo",
      authenticated: true,
      email: runtimeConfig.demoEmail,
      role: findDemoUserByEmail(runtimeConfig.demoEmail)?.role ?? "owner",
      loginPath: "/login",
      reason: "demo_mode"
    };
  }

  const supabase = await createSupabaseServerClient();
  const result = await supabase?.auth.getUser();
  const user = result?.data.user;
  if (user?.id && !result?.error) {
    return {
      mode: "supabase",
      authenticated: true,
      email: user.email,
      loginPath: "/login",
      reason: "authenticated"
    };
  }

  return {
    mode: "supabase",
    authenticated: false,
    loginPath: "/login",
    reason: "missing_session"
  };
}
