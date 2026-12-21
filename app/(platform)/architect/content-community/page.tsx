import { revalidatePath } from "next/cache";
import { renderArchitectMissionControlLane } from "@/app/(platform)/architect/_mission-control-page";
import { getPlatformAdminUser } from "@/lib/auth/guards";
import { isolatedDatabase } from "@/lib/community/server";
import { isDemoMode } from "@/lib/config/runtime";

type Report={id:string;body:string;media:string|null;reports:number};

async function review(form:FormData){
  "use server";
  const admin=await getPlatformAdminUser();
  const {error}=await isolatedDatabase().rpc("social_reports_v1",{
    moderator_id:admin.id,item:form.get("post"),decision:form.get("decision")
  });
  if(error)throw Error("Report unavailable. Refresh the queue before continuing.");
  revalidatePath("/architect/content-community");
}

async function ReportQueue(){
  const admin=await getPlatformAdminUser();
  if(isDemoMode())return null;
  const db=isolatedDatabase();
  const result=await db.rpc("social_reports_v1",{moderator_id:admin.id});
  if(result.error)return <p role="alert">Reports unavailable</p>;
  const reports:Report[]=result.data;
  return <section className="p-6"><h2>Reported posts ({reports.length})</h2>
    {await Promise.all(reports.map(async r=>{
      const link=r.media?(await db.storage.from("client-community").createSignedUrl(r.media,120)).data?.signedUrl:null;
      return <form className="my-4 space-y-3 rounded-xl border p-4" action={review} key={r.id}>
        <input type="hidden" name="post" value={r.id}/>
        <strong>{r.reports} reports</strong><p>{r.body}</p>
        {link&&<a href={link} target="_blank" rel="noreferrer">Review attachment</a>}
        <div className="flex gap-6"><button name="decision" value="hide">Hide post</button>
        <button name="decision" value="keep" disabled={!!r.media&&!link}>Keep visible</button></div>
      </form>;
    }))}
  </section>;
}
export default async function ArchitectContentCommunityPage(){
  return <>{await ReportQueue()}{await renderArchitectMissionControlLane("content_community")}</>;
}
