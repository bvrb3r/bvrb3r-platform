import "server-only";
import { createHash } from "node:crypto";

const pathPattern = /^[a-f0-9-]{36}\/(?:avatar-)?[a-f0-9-]{36}\.webp$/;
const digestPattern = /^[a-f0-9]{32}$/;
const storage = "https://xtgothygxfdiifolfxwa.supabase.co";
const prefix = "/storage/v1/object/sign/client-community/";

export function pictureTag(viewer: string, path: string) {
  if (!pathPattern.test(path)) return null;
  return createHash("sha256").update(JSON.stringify([viewer, path])).digest("hex").slice(0, 32);
}

// No names, paths, credentials or access decisions are accepted from the hint.
// The only candidates are immutable files in the current authorized screen.
export function splitDashboardPhotos(
  viewer: string, authorized: string[], hint?: string,
  source: "home" | "discover" | "profile" = "home",
) {
  const tags = new Set(hint && hint.length <= 230 ? hint.split(".").filter(x => digestPattern.test(x)) : []);
  const links = new Map<string, string>();
  if (tags.size) for (const path of authorized) {
    const tag = pictureTag(viewer, path);
    if (tag && tags.has(tag)) links.set(path, "/api/community/feed?homePhoto=" + tag + (source === "home" ? "" : "&from=" + source));
  }
  return { links, remaining: authorized.filter(path => !links.has(path)) };
}

// A stale cookie (e.g. another tab) can never authorize a storage read.
// Match the digest against freshly issued, exact-origin image URLs only.
export function currentPhoto(viewer: string, tag: string, urls: (string | null | undefined)[]) {
  if (!digestPattern.test(tag)) return null;
  for (const src of urls) {
    if (!src?.startsWith(storage + prefix)) continue;
    try {
      const url = new URL(src);
      if (url.origin === storage && url.pathname.startsWith(prefix) && url.searchParams.get("token") &&
          pictureTag(viewer, url.pathname.slice(prefix.length)) === tag) return src;
    } catch { /* Ignore a malformed URL. */ }
  }
  return null;
}
