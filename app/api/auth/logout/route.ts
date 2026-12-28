import { NextRequest, NextResponse } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { DEMO_SESSION_COOKIE } from "@/lib/auth/demo-auth";
import { isSessionIsolationCookieName } from "@/lib/auth/session-isolation";

export const dynamic = "force-dynamic";

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  response.headers.set("Pragma", "no-cache");
  return response;
}

function expireCookie(response: NextResponse, name: string) {
  response.cookies.set(name, "", {
    path: "/",
    maxAge: 0,
    expires: new Date(0),
    sameSite: "lax", secure: name.startsWith("__Host-")
  });
}

function expireSessionCookies(request: NextRequest, response: NextResponse) {
  const cookieNames = new Set([
    DEMO_SESSION_COOKIE,
    ...request.cookies.getAll().map((cookie) => cookie.name).filter(isSessionIsolationCookieName)
  ]);

  cookieNames.forEach((name) => expireCookie(response, name));
  // This httpOnly receipt is scoped to the dashboard and is not included
  // in the request to /api/auth/logout. Expire it using its original path.
  response.cookies.set("signup-age", "", {
    path: "/dashboard/client", secure: true, httpOnly: true, sameSite: "lax", maxAge: 0
  });
}

export async function POST(request: NextRequest) {
  const response = noStore(NextResponse.json({ ok: true }));
  expireSessionCookies(request, response);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return response;
  }

  try {
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        }
      }
    });

    const { error } = await supabase.auth.signOut();
    // Never report remote revocation as successful if the provider failed.
    if (error && error.name !== "AuthSessionMissingError") throw error;
    expireSessionCookies(request, response);
  } catch {
    const failed = noStore(NextResponse.json({
      ok: false, error: "LOGOUT_FAILED",
      message: "This browser was cleared. We couldn’t confirm sign-out on the server."
    }, { status: 503 }));
    expireSessionCookies(request, failed);
    return failed;
  }

  return response;
}
