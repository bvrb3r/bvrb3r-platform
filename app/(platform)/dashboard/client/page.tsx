import { DashboardReadUnavailable, withDashboardRecovery } from "@/lib/community/dashboard-recovery";
import { DashboardRetry } from "@/components/client-experience/dashboard-retry";
import { stagingRead } from "@/lib/auth/staging-inputs";
import { cookies } from "next/headers";
import { z } from "zod";
import { getAuthorizedUser } from "@/lib/auth/guards";
import { AgeCheck } from "@/components/client-experience/age-check";
import { community, ageStatus, isolatedDatabase } from "@/lib/community/server";
import { scopeFor, socialView } from "@/lib/community/model";
import { ClientCommunity } from "@/components/client-experience/client-community";

import { verifiedPreviewSubject } from "@/lib/auth/session";
import { isDashboardPreview, startDashboardTiming } from "@/lib/community/dashboard-read";

type Params = { view?: string; id?: string; q?: string; page?: string };
export default async function ClientDashboardPage({ searchParams }: { searchParams: Promise<Params> }) {
  const started = performance.now();
  const preview = isDashboardPreview();
  const gate = preview ? verifiedPreviewSubject().then(async id => {
    if (!id) return null;
    const read = await stagingRead(id);
    return { id, status: read?.inputs.eligibility ?? await ageStatus(id), prepared: read?.prepared };
  }).catch(() => null) : null;
  const user = await withDashboardRecovery(getAuthorizedUser(["client_user", "barber_user", "shop_owner_user"]));
  if (user instanceof DashboardReadUnavailable) return <DashboardRetry view={user.view} />;
  const verified = await gate;
  let status = verified?.id === user.id ? verified.status : await ageStatus(user.id).catch(() => "unavailable");
  if (status === "required") {
    const receipt = z.string().uuid().safeParse((await cookies()).get("signup-age")?.value);
    const result = await isolatedDatabase().rpc("finish_signup_age", {
      actor_id: user.id, oauth_receipt: receipt.success ? receipt.data : null
    });
    status = result.error || !result.data ? "unavailable" : result.data;
  }
  if (status !== "eligible") return <AgeCheck initial={status} />;
  const params = await searchParams;
  const view = socialView(params.view);
  const id = typeof params.id === "string" ? params.id : undefined;
  const page = typeof params.page === "string" ? params.page : undefined;
  const q = params.q;
  const scope = scopeFor(view, id, page, typeof q === "string" ? q : "");
  const windowed = preview && !scope.subject && (view === "home" || view === "discover");
  const timing = windowed || preview && !scope.subject && !scope.page_no && !scope.term &&
    ["home","discover","profile","activity","create","notifications","inbox"].includes(view)
    ? startDashboardTiming(performance.now()-started) : undefined;
  const prepared = verified?.id === user.id && verified.prepared?.view === view &&
    !scope.subject && !scope.term && !scope.page_no ? verified.prepared : undefined;
  const initial = await community(user.id, "read", null, "", undefined, scope, undefined, undefined, [], view, timing, windowed ? "" : undefined, prepared).catch(() => null);
  if (timing) timing.totalMs = Math.round(performance.now()-started);
  return (
    <ClientCommunity
      key={[user.id, view, id, page, scope.term].join("/")}
      dashboardTiming={timing ? JSON.stringify(timing) : undefined}
      viewerId={user.id}
      name={user.canonicalFullName ?? user.name}
      term={scope.term}
      initial={initial}
      view={view}
      subject={scope.subject}
      page={scope.page_no}
    />
  );
}
