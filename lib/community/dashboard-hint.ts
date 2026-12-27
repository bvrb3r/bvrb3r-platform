// A scheduling hint only. Never accept identity or authorization from a header.
export const viewHeader = "x-bvrb3r-dashboard-view";
const views = ["home", "discover", "create", "activity", "profile", "notifications", "inbox"] as const;
export type DashboardView = (typeof views)[number];
export function isDashboardView(value: unknown): value is DashboardView {
  return typeof value === "string" && views.some(view => view === value);
}

export function dashboardHint(method: string, url: Pick<URL, "pathname" | "searchParams">) {
  if (method !== "GET" || url.pathname !== "/dashboard/client") return null;
  const query = url.searchParams;
  if (query.has("q") || query.has("page") || query.has("id") || query.getAll("view").length > 1) return null;
  const view = query.get("view") ?? "home";
  return isDashboardView(view) ? view : null;
}
