import {revalidatePath} from "next/cache";
import {getPlatformAdminUser} from "@/lib/auth/guards";
import {isolatedDatabase} from "@/lib/community/server";
import {isDemoMode} from "@/lib/config/runtime";

type RequestRow={actor:string;kind:string;details:string;status:string;submitted:string};
async function decide(form:FormData){
  "use server";
  const user=await getPlatformAdminUser();
  const result=await isolatedDatabase().rpc("client_review_v1",{
    reviewer_id:user.id,applicant_id:form.get("actor"),lane:form.get("kind"),
    decision:form.get("decision"),submitted_at:form.get("submitted")
  });
  if(result.error) throw Error("Request changed or verification incomplete. Refresh and check approval.");
  revalidatePath("/architect/verifications");
}
export async function AccessReview(){
  if(isDemoMode())return null;
  const user=await getPlatformAdminUser();
  const result=await isolatedDatabase().rpc("client_review_v1",{reviewer_id:user.id});
  if(result.error)return <p role="alert">Professional requests unavailable.</p>;
  const rows:RequestRow[]=result.data??[];
  return <details className="p-5">
    <summary>Professional access requests ({rows.length})</summary>
    <p>Review requests here. Only verified professional records can activate a badge.</p>
    {rows.map(r=><form key={r.actor+r.kind} action={decide} className="my-3 space-y-3 rounded-xl border p-4">
      <strong>{r.kind} · {r.status}</strong><p>{r.details}</p><small>{r.actor}</small>
      <input name="actor" type="hidden" value={r.actor}/>
      <input name="kind" type="hidden" value={r.kind}/>
      <input name="submitted" type="hidden" value={r.submitted}/>
      <select name="decision" aria-label="Review decision">
        <option value="under_review">Start review</option><option value="needs_update">Request update</option>
        <option value="rejected">Reject</option><option value="closed">Close after verification</option>
      </select><button type="submit">Save review</button>
    </form>)}
  </details>;
}
