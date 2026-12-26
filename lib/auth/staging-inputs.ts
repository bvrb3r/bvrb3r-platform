import "server-only";
import { cache } from "react";
import { z } from "zod";
import { isDashboardPreview } from "@/lib/community/dashboard-read";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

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

// This cache lasts only for the current React server render. The input is the
// subject returned by auth.getUser(). Never read an ID from route parameters.
export const stagingInputs = cache(async (subject: string): Promise<StagingInputs | null> => {
  if (!isDashboardPreview() || !id.safeParse(subject).success) return null;
  const db = createSupabaseAdminClient();
  if (!db) return null;
  const result = await db.rpc("staging_session_inputs_v1", { subject_id: subject });
  // Absence includes mixed roles, explicit control records and operator accounts.
  // Use the full readers when the shortcut cannot prove the exact case.
  if (result.error || !result.data) return null;
  const parsed = schema.safeParse(result.data);
  if (!parsed.success) return null;
  const input = parsed.data;
  if (input.subject !== subject || input.profile.id !== subject || input.client.profile_id !== subject) {
    throw new Error("Unexpected staging subject");
  }
  return input;
});
