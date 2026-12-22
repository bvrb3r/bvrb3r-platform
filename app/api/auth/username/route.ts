import { getCurrentUserFromServer } from "@/lib/auth/session";
import { isRoleAllowed } from "@/lib/auth/roles";
import { isolatedDatabase } from "@/lib/community/server";
import { handleProblem, normalizeHandle } from "@/lib/profile/username";

function reply(status: number, available = false) {
  return Response.json({ available }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return reply(403);
  if (Number(request.headers.get("content-length")) > 1024) return reply(413);
  const body = await request.json().catch(() => null);
  if (typeof body?.username !== "string") return reply(400);
  const p_name = normalizeHandle(body.username);
  if (handleProblem(p_name)) return reply(400);
  try {
    if (body.action === "check") {
      const { data, error } = await isolatedDatabase().rpc("signup_username_available", { p_name });
      return error || typeof data !== "boolean" ? reply(503) : reply(200, data);
    }
    if (body.action !== "claim" || (body.previous != null && typeof body.previous !== "string"))
      return reply(400);
    const { user, authenticated, mode } = await getCurrentUserFromServer();
    if (
      mode !== "supabase" ||
      !authenticated ||
      user.accountStatus !== "active" ||
      !isRoleAllowed(user.role, ["client_user", "barber_user", "shop_owner_user"])
    )
      return reply(403);
    const { error } = await isolatedDatabase().rpc("save_user_handle", {
      p_name,
      p_actor: user.id,
      p_previous: body.previous ?? null,
    });
    if (!error) return reply(200);
    return reply(error.code === "23505" || error.code === "22023" ? 409 : 503);
  } catch {
    return reply(503);
  }
}
