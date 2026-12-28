import { isIsolatedRecoveryProject } from "@/lib/auth/password-recovery";
import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  applySignupRoleIntentForAuthUser,
  buildRuntimeUserFromProductionAuth,
  ensureCanonicalProfileForAuthUser
} from "@/lib/auth/production-identity";
import { resolveSafePostAuthReturnPath } from "@/lib/auth/post-auth-return";
import { SIGNUP_ROLE_INTENT_COOKIE } from "@/lib/auth/signup-role-intent";
import { resolvePostAuthDestination } from "@/lib/onboarding/service";

const CALLBACK_REDIRECT_PATH = "/auth/callback";

type AuthCookie = Parameters<SetAllCookies>[0][number];

function createRequestId() {
  return globalThis.crypto?.randomUUID?.() ?? `auth-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function toLoginUrl(origin: string, message: string) {
  const loginUrl = new URL("/login", origin);
  loginUrl.searchParams.set("error", message);
  return loginUrl;
}

function redirectWithAuthCookies(url: URL, cookiesToSet: AuthCookie[], options?: { clearSignupRoleIntent?: boolean }) {
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  for (const { name, value, options } of cookiesToSet) {
    response.cookies.set(name, value, options);
  }
  if (options?.clearSignupRoleIntent) {
    response.cookies.set(SIGNUP_ROLE_INTENT_COOKIE, "", {
      maxAge: 0,
      path: "/"
    });
  }
  return response;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const requestId = createRequestId();
  const code = requestUrl.searchParams.get("code");
  const error = requestUrl.searchParams.get("error");
  const callbackType = requestUrl.searchParams.get("type");
  const isPasswordRecovery = callbackType === "recovery";

  const stagingRecovery = isPasswordRecovery && isIsolatedRecoveryProject();
  function retryRecovery(reason: "browser" | "expired") {
    const response = NextResponse.redirect(new URL("/forgot-password?retry=" + reason, requestUrl.origin));
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
  if (stagingRecovery && (error || !code)) return retryRecovery("expired");

  console.info("[auth] OAuth callback exchange entered", {
    requestId,
    origin: requestUrl.origin,
    hasCode: Boolean(code),
    hasError: Boolean(error),
    hasNext: requestUrl.searchParams.has("next"),
    isPasswordRecovery
  });

  if (error) {
    console.error("[auth] OAuth callback exchange received provider error", {
      requestId
    });
    return NextResponse.redirect(toLoginUrl(requestUrl.origin, "Sign-in link unavailable."));
  }

  const callbackUrl = new URL(CALLBACK_REDIRECT_PATH, requestUrl.origin);
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!code) {
    console.error("[auth] OAuth callback exchange missing code", {
      requestId,
      origin: requestUrl.origin
    });
    return NextResponse.redirect(toLoginUrl(requestUrl.origin, "Missing OAuth callback code."));
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error("[auth] OAuth callback exchange missing Supabase env", {
      requestId,
      hasSupabaseUrl: Boolean(supabaseUrl),
      hasSupabaseAnonKey: Boolean(supabaseAnonKey)
    });
    return NextResponse.redirect(toLoginUrl(requestUrl.origin, "Supabase auth is not configured for this deployment."));
  }

  const cookieStore = await cookies();
  const signupRoleIntent = cookieStore.get(SIGNUP_ROLE_INTENT_COOKIE)?.value;
  let authCookiesToSet: AuthCookie[] = [];
  const exchangeResponse = NextResponse.redirect(callbackUrl);
  const setAllCookies: SetAllCookies = (cookiesToSet) => {
    authCookiesToSet = cookiesToSet;
    cookiesToSet.forEach(({ name, value, options }) => {
      cookieStore.set(name, value, options);
      exchangeResponse.cookies.set(name, value, options);
    });
  };

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll: setAllCookies
    }
  });

  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) {
    if (stagingRecovery) {
      return retryRecovery(exchangeError.code === "pkce_code_verifier_not_found" ? "browser" : "expired");
    }
    console.error("[auth] Supabase OAuth code exchange failed", {
      requestId,
      status: exchangeError.status
    });
    return redirectWithAuthCookies(toLoginUrl(requestUrl.origin, "OAuth exchange failed"), authCookiesToSet);
  }

  console.info("[auth] Supabase OAuth code exchange succeeded", {
    requestId,
    authCookieCount: authCookiesToSet.length
  });

  const { data: userData, error: userError } = await supabase.auth.getUser();
  const authUser = userError ? null : userData.user;
  if (!authUser) {
    if (stagingRecovery) return retryRecovery("expired");
    console.error("[auth] OAuth exchange completed but no server session user was available", {
      requestId,
      status: userError?.status
    });
    return redirectWithAuthCookies(
      toLoginUrl(requestUrl.origin, "OAuth succeeded but the server session could not be established."),
      authCookiesToSet
    );
  }

  console.info("[auth] OAuth session established", {
    requestId,
    isPasswordRecovery
  });

  if (isPasswordRecovery) {
    return redirectWithAuthCookies(new URL("/reset-password?recovery=1", requestUrl.origin), authCookiesToSet);
  }

  try {
    const identityUser = {
      id: authUser.id,
      email: authUser.email,
      phone: authUser.phone,
      email_confirmed_at: authUser.email_confirmed_at,
      phone_confirmed_at: authUser.phone_confirmed_at,
      user_metadata: authUser.user_metadata as Record<string, unknown> | undefined
    };

    await ensureCanonicalProfileForAuthUser(identityUser);
    await applySignupRoleIntentForAuthUser(identityUser, signupRoleIntent);
    const runtimeUser = await buildRuntimeUserFromProductionAuth(identityUser);
    const fallbackDestination = await resolvePostAuthDestination(runtimeUser);
    const requestedDestination = resolveSafePostAuthReturnPath(runtimeUser, requestUrl.searchParams.get("next"));
    const destination = runtimeUser.accountStatus === "active" && fallbackDestination.startsWith("/dashboard/")
      ? requestedDestination ?? fallbackDestination : fallbackDestination;

    console.info("[auth] OAuth callback next path resolved", { requestId });

    return redirectWithAuthCookies(new URL(destination, requestUrl.origin), authCookiesToSet, {
      clearSignupRoleIntent: Boolean(signupRoleIntent)
    });
  } catch {
    console.error("[auth] OAuth routing failed", { requestId });
    return redirectWithAuthCookies(new URL("/post-auth", requestUrl.origin), authCookiesToSet, {
      clearSignupRoleIntent: Boolean(signupRoleIntent)
    });
  }
}
