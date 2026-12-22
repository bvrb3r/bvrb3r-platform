export const CANONICAL_SHOP_ROUTE_USERNAME_RESERVATIONS = [
  "ai",
  "analytics",
  "bridge",
  "chairfill",
  "chairs",
  "floor",
  "home",
  "identity",
  "kiosk",
  "messages",
  "money",
  "more",
  "policies",
  "rent",
  "reports",
  "schedule",
  "switch",
  "sync",
  "team",
  "tv",
  "verify",
] as const;

export const RESERVED_PUBLIC_USERNAMES = new Set([
  "admin",
  "support",
  "bvrb3r",
  "help",
  "payments",
  "system",
  "official",
  "login",
  "signup",
  "dashboard",
  "api",
  "client",
  "barber",
  "shop",
  "owner",
  "architect",
  "settings",
  "profile",
  "public",
  ...CANONICAL_SHOP_ROUTE_USERNAME_RESERVATIONS,
]);

export function normalizeHandle(value: string) {
  return value.trim().replace(/^@/, "").toLowerCase();
}

export function handleProblem(handle: string) {
  if (!/^[a-z0-9_-]{3,32}$/.test(handle)) {
    return "Use 3–32 letters, numbers, underscores or hyphens.";
  }
  if (RESERVED_PUBLIC_USERNAMES.has(handle)) return "This username is reserved. Try another.";
  return null;
}
