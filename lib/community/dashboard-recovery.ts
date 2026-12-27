import type { DashboardView } from "./dashboard-hint";
import { isDashboardPreview } from "./dashboard-read";

// Only a read that could not complete is recoverable. Redirects, invalid
// identities, malformed payloads and unexpected exceptions must propagate.
export class DashboardReadUnavailable extends Error {
  constructor(readonly view: DashboardView, readonly reason: "busy" | "lookup") {
    super(reason === "busy" ? "Dashboard queue unavailable" : "Dashboard lookup unavailable");
  }
}

export async function withDashboardRecovery<T>(read: Promise<T>) {
  try {
    return await read;
  } catch (error) {
    if (!isDashboardPreview() || !(error instanceof DashboardReadUnavailable)) throw error;
    return error;
  }
}
