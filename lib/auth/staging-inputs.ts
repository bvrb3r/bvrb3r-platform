import "server-only";
import { cookies, headers } from "next/headers";
import { isDashboardView, viewHeader, type DashboardView } from "@/lib/community/dashboard-hint";
import { DashboardReadUnavailable } from "@/lib/community/dashboard-recovery";
import { createReadQueue, ReadQueueError, runFeedRead } from "@/lib/community/read-queue.mjs";
import { cache } from "react";
import { z } from "zod";
import { isDashboardPreview } from "@/lib/community/dashboard-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Backpressure is local to the isolated preview. A request acquires the
// narrower limit before joining the shared pool, leaving room for pagination.
// Normally serialize per worker. If one authorized operation has been
// outstanding for 110 ms, let one other caller proceed in the shared pool.
// No retries, shared responses or changes to access and timeout checks.
const dashboardReads = createReadQueue(1, 32, 4000, 110);

const id = z.string().uuid();
const nullable = z.string().nullable();
const schema = z.object({
  version: z.literal(1),
  subject: id,
  operatorAbsent: z.literal(true),
  controlAbsent: z.literal(true),
  eligibility: z.literal("eligible"),
  profile: z.object({
    id,
    role: z.literal("client_user"),
    primary_onboarding_role: z.literal("client"),
    onboarding_state: z.literal("active"),
    full_name: nullable, email: nullable, phone: nullable,
    phone_verified_at: z.string().min(1)
  }),
  client: z.object({ id, profile_id: id, reference_code: nullable })
});

export type StagingInputs = z.infer<typeof schema>;

export type PreparedRead = {
  subject: string;
  photoHints?: string;
  view: DashboardView;
  payload: unknown;
  queueMs: number;
  queryMs: number;
};

function validated(subject: string, value: unknown): StagingInputs | null {
  const parsed = schema.safeParse(value);
  if (!parsed.success) return null;
  const input = parsed.data;
  if (input.subject !== subject || input.profile.id !== subject || input.client.profile_id !== subject) {
    throw new Error("Unexpected staging subject");
  }
  return input;
}

// React discards this cache after the current server render. The key is the
// subject from auth.getUser(), never an email, header or client-supplied ID.
export const stagingRead = cache(async (subject: string): Promise<{
  inputs: StagingInputs;
  prepared?: PreparedRead;
  emptyLayout?: boolean;
} | null> => {
  if (!isDashboardPreview() || !id.safeParse(subject).success) return null;
  const db = createSupabaseAdminClient();
  if (!db) return null;
  let view: string | null;
  let photoHints: string | undefined;
  try {
    const h = await headers();
    view = h.get(viewHeader);
    // A non-sensitive cache hint can only affect how authorized images arrive.
    // Never defer native image loading for full document visits.
    if ((view === "home" || view === "discover" || view === "profile") && h.get("sec-fetch-dest") === "empty") {
      photoHints = (await cookies()).get("__Host-b3-pictures")?.value;
    }
  } catch { view = null; }
  if (isDashboardView(view)) {
    const queued = performance.now();
    return dashboardReads(() => runFeedRead(async () => {
      const start = performance.now();
      const result = await db.rpc("staging_dashboard_bundle_v1", {
        subject_id: subject, destination: view,
      }).abortSignal(AbortSignal.timeout(8000));
      if (result.error) throw new DashboardReadUnavailable(view, "lookup");
      if (!result.data) return null; // Mixed roles and controlled accounts use canonical guards.
      const inputs = validated(subject, result.data.inputs);
      if (!inputs || result.data.view !== view || !result.data.payload) throw new Error("Invalid dashboard bundle");
      const evidence = result.data.layoutRead;
      const emptyLayout = evidence?.version === 1 && evidence.subject === subject &&
        evidence.noEntitlements === true && evidence.noBalanceLines === true &&
        result.data.payload.gate === "eligible";
      return { inputs, emptyLayout, prepared: {
        subject, view, photoHints, payload: result.data.payload,
        queueMs: Math.round(start - queued), queryMs: Math.round(performance.now() - start),
      } };
    })).catch((error: unknown) => {
      if (error instanceof ReadQueueError) throw new DashboardReadUnavailable(view, "busy");
      if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
        throw new DashboardReadUnavailable(view, "lookup");
      }
      throw error;
    });
  }
  const result = await db.rpc("staging_session_inputs_v1", { subject_id: subject });
  const inputs = result.error ? null : validated(subject, result.data);
  return inputs ? { inputs } : null;
});

export async function stagingInputs(subject: string): Promise<StagingInputs | null> {
  return (await stagingRead(subject))?.inputs ?? null;
}
