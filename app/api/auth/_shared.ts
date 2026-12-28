import { randomUUID } from "node:crypto";
import type { Route } from "next";
import { NextResponse } from "next/server";
import {
  applySignupRoleIntentForAuthUser,
  buildRuntimeUserFromProductionAuth,
  getContactVerificationState,
} from "@/lib/auth/production-identity";
import { getCurrentUserFromServer } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/config/runtime";
import { resolvePostAuthDestination } from "@/lib/onboarding/service";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const AUTH_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
} as const;

export type AuthUserLike = {
  id: string;
  email?: string | null;
  phone?: string | null;
  email_confirmed_at?: string | null;
  phone_confirmed_at?: string | null;
  user_metadata?: Record<string, unknown>;
};

export type AuthRouteContext = {
  requestId: string;
  route: string;
};

export function createAuthRouteContext(route: string): AuthRouteContext {
  return {
    requestId: randomUUID(),
    route,
  };
}

export function logAuthRoute(
  context: AuthRouteContext,
  event: string,
  details?: Record<string, unknown>,
) {
  console.info(`[auth-route] ${event}`, {
    requestId: context.requestId,
    route: context.route,
    ...(typeof details?.status === "number" ? { status: details.status } : {}),
  });
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }

  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  return "Unable to complete the authentication request.";
}

export async function readAuthJsonBody(request: Request, context: AuthRouteContext) {
  const rawBody = await request.text().catch(() => "");
  let body: unknown = {};

  if (rawBody.trim()) {
    try {
      body = JSON.parse(rawBody);
    } catch {
      logAuthRoute(context, "request_body_parse_failed", {
        rawBodyLength: rawBody.length,
      });
      throw new Error("Request body must be valid JSON.");
    }
  }

  logAuthRoute(context, "request_body_received");
  return body;
}

export async function getAuthenticatedAuthUser(): Promise<AuthUserLike> {
  if (isDemoMode()) {
    const session = await getCurrentUserFromServer();
    if (!session.authenticated) {
      throw new Error("auth_required");
    }

    return {
      id: session.user.id,
      email: session.user.email,
      phone: session.user.phone,
      email_confirmed_at: session.user.emailVerified === false ? null : new Date().toISOString(),
      phone_confirmed_at: session.user.phoneVerified === false ? null : new Date().toISOString(),
      user_metadata: {
        full_name: session.user.name,
        phone: session.user.phone ?? "",
      },
    };
  }

  const supabase = await createSupabaseServerClient();
  const result = await supabase?.auth.getUser();
  if (result?.error || !result?.data.user) {
    throw new Error("auth_required");
  }

  return {
    id: result.data.user.id,
    email: result.data.user.email,
    phone: result.data.user.phone,
    email_confirmed_at: result.data.user.email_confirmed_at,
    phone_confirmed_at: result.data.user.phone_confirmed_at,
    user_metadata: result.data.user.user_metadata as Record<string, unknown> | undefined,
  };
}

export async function getAuthenticatedAuthUserForRoute(
  context: AuthRouteContext,
): Promise<AuthUserLike> {
  logAuthRoute(context, "auth_lookup_started");

  try {
    const authUser = await getAuthenticatedAuthUser();
    logAuthRoute(context, "auth_lookup_succeeded", {
      userId: authUser.id,
      hasEmail: Boolean(authUser.email),
      emailVerified: Boolean(authUser.email_confirmed_at),
      hasPhone: Boolean(authUser.phone),
      phoneVerified: Boolean(authUser.phone_confirmed_at),
    });
    return authUser;
  } catch (error) {
    logAuthRoute(context, "auth_lookup_failed");
    throw error;
  }
}

export async function resolveAuthenticatedNextPath(authUser: AuthUserLike): Promise<Route> {
  await applySignupRoleIntentForAuthUser(authUser);
  const contactState = await getContactVerificationState(authUser);
  if (!contactState.canContinue) {
    console.info("[auth] resolve next path result", {
      userId: authUser.id,
      reason: "contact_incomplete",
      nextPath: "/verify-contact",
    });
    return "/verify-contact";
  }

  if (contactState.requiresRoleSelection) {
    console.info("[auth] resolve next path result", {
      userId: authUser.id,
      reason: "role_selection_required",
      nextPath: "/role-select",
    });
    return "/role-select";
  }

  const runtimeUser = await buildRuntimeUserFromProductionAuth(authUser);
  const nextPath = await resolvePostAuthDestination(runtimeUser);
  console.info("[auth] resolve next path result", {
    userId: authUser.id,
    runtimeRole: runtimeUser.role,
    accountStatus: runtimeUser.accountStatus,
    primaryOnboardingRole: runtimeUser.primaryOnboardingRole,
    onboardingState: runtimeUser.onboardingState,
    nextPath,
  });
  return nextPath;
}

export async function withResolvedAuthNextPath<T extends Record<string, unknown>>(
  authUser: AuthUserLike,
  payload: T,
): Promise<T & { nextPath: Route }> {
  return {
    ...payload,
    nextPath: await resolveAuthenticatedNextPath(authUser),
  };
}

// Only known messages are safe to display. Providers and databases can include
// personal data and internal details in both error messages and diagnostics.
const validationErrors = new Set([
  "Request body must be valid JSON.",
  "First and last name are required.",
  "A valid phone number is required.",
  "An email address is required.",
  "No active SMS verification code was found.",
  "That verification code has expired. Request a new SMS code.",
  "That verification code was requested for a different phone number.",
  "That verification code is not valid.",
  "Phone number changed. Request a new verification code.",
  "SMS verification failed. Request a new code and try again.",
]);

export function toAuthErrorResponse(error: unknown, context?: AuthRouteContext) {
  const message = getErrorMessage(error);
  function respond(status: number, description: string) {
    if (context) logAuthRoute(context, "route_failed", { status });
    return NextResponse.json(
      { error: description, requestId: context?.requestId },
      {
        status,
        headers: AUTH_NO_STORE_HEADERS,
      },
    );
  }
  if (message === "auth_required") return respond(401, "Please log in again.");
  if (validationErrors.has(message)) return respond(400, message);
  if (message === "Too many requests. Please wait before trying again.") return respond(429, message);
  if (message === "SMS verification is unavailable. Please try again later.")
    return respond(503, message);
  return respond(500, "We couldn’t complete that request. Please try again.");
}
