import { NextResponse } from "next/server";
import { z } from "zod";
import { isolatedDatabase } from "@/lib/community/server";

const input = z.object({
  born: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  method: z.enum(["email", "google", "apple"])
});

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return new Response(null, {status: 403});
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, {status: 400});
  try {
    const {data, error} = await isolatedDatabase().rpc("issue_signup_age_receipt", parsed.data);
    if (error) return new Response(null, {status: 503});
    if (!data) return new Response(null, {status: 422});
    const response = NextResponse.json({receipt: data}, {headers: {"Cache-Control": "private, no-store"}});
    if (parsed.data.method !== "email") {
      response.cookies.set("signup-age", data, {
        httpOnly: true, secure: true, sameSite: "lax", maxAge: 86400, path: "/dashboard/client"
      });
    }
    return response;
  } catch {
    return new Response(null, {status: 503});
  }
}
