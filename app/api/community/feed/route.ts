import { getCurrentUserFromServer } from "@/lib/auth/session";
import { isRoleAllowed } from "@/lib/auth/roles";
import { isDashboardPreview, startDashboardTiming } from "@/lib/community/dashboard-read";
import { currentPhoto } from "@/lib/community/photo-hints";
import { scopeFor } from "@/lib/community/model";
import { community, FeedChanged, FeedDenied } from "@/lib/community/server";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const fail = (status: number) => new Response(null, { status, headers });
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

// No state-changing operation or caller-selected actor. Keep the cursor out of URLs.
export async function GET(req: Request) {
  if (!isDashboardPreview()) return fail(404);
  const h = req.headers;
  if (h.get("sec-fetch-site") !== "same-origin" ||
      (h.has("origin") && h.get("origin") !== new URL(req.url).origin)) return fail(403);
  const search = new URL(req.url).searchParams;
  const tag = search.get("homePhoto");
  if (tag !== null) {
    const source = search.get("from") ?? "home";
    if (source !== "home" && source !== "discover" && source !== "profile") return fail(400);
    if (h.get("sec-fetch-dest") !== "image" || !/^[a-f0-9]{32}$/.test(tag)) return fail(400);
    try {
      const { user, authenticated, mode } = await getCurrentUserFromServer();
      if (mode !== "supabase" || !authenticated || user.accountStatus !== "active" ||
          user.role !== "client_user") return fail(403);
      // No caller-selected subject, key or redirect target. Re-evaluate the
      // current authorized screen without hints before returning a short-lived link.
      const snapshot = await community(user.id, "read", null, "", undefined, scopeFor(source),
        undefined, undefined, [], source, startDashboardTiming(0), source === "profile" ? undefined : "");
      const url = currentPhoto(user.id, tag, [
        ...snapshot.posts.flatMap(p => [p.avatar, p.media, ...(p.photos ?? [])]),
        ...(source === "profile" ? [snapshot.person?.avatar] : []),
        ...(source === "discover" ? (snapshot.suggested ?? []).map(p => p.avatar) : []),
      ]);
      return url ? new Response(null, { status: 302, headers: {
        ...headers, "Referrer-Policy": "no-referrer", Location: url,
      } }) : fail(404);
    } catch (error) {
      return fail(error instanceof FeedDenied ? 403 : 503);
    }
  }
  const view = h.get("x-feed-view");
  const page = h.get("x-feed-page");
  const prefix = h.get("x-feed-prefix") ?? "";
  if ((view !== "home" && view !== "discover") || !page || !/^(0|[1-9]\d{0,4})$/.test(page) ||
      Number(page) > 10000 || prefix.length > 1109 || (!prefix && page === "0")) return fail(400);
  const ids = prefix ? prefix.split(",") : [];
  if (ids.length > 30 || ids.some(id => !uuid.test(id)) || new Set(ids).size !== ids.length) return fail(400);
  let term: string;
  try { term = decodeURIComponent(h.get("x-feed-term") ?? ""); } catch { return fail(400); }
  if (term.length > 80) return fail(400);

  try {
    const { user, authenticated, mode } = await getCurrentUserFromServer();
    if (mode !== "supabase" || !authenticated || user.accountStatus !== "active" ||
        !isRoleAllowed(user.role, ["client_user","barber_user","shop_owner_user"]) ||
        user.id !== h.get("x-feed-viewer")) return fail(403);
    // The same RPC checks eligibility and current visibility for every slice.
    const data = await community(user.id, "read", null, "", undefined, scopeFor(view, null, page, term),
      undefined, undefined, [], view, startDashboardTiming(0), prefix);
    return Response.json({ posts: data.posts, more: data.feedMore, next: data.feedNext }, { headers });
  } catch (error) {
    if (error instanceof FeedDenied) return fail(403);
    if (error instanceof FeedChanged) return fail(409);
    return fail(503);
  }
}
