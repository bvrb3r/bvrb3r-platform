import Link from "next/link";
import {isolatedDatabase} from "@/lib/community/server";

type Row={name:string;city:string;team:number;starts_at:string;status:string};
export async function ScopedOverview({actor,lane}:{actor:string;lane:"barber"|"shop"|"client"}){
  const result=await isolatedDatabase().rpc("client_workspace_v1",{a:actor,lane});
  const rows:Row[]=result.data??[];
  const title={barber:"Professional Dashboard",shop:"Business Dashboard",client:"My appointments"}[lane];
  return <main className="mx-auto max-w-xl space-y-6 p-6">
    <Link href="/dashboard/client">← Client Home</Link>
    <h1 className="text-3xl font-bold">{title}</h1>
    <h2>{lane==="shop"?"Verified shops":lane==="barber"?"Upcoming appointments":"Recent appointments"}</h2>
    {result.error?<p role="alert">Cannot load this workspace. Return home and check your access.</p>:
      rows.length?rows.map((r,i)=><article key={i} className="rounded-xl border p-4">
        {lane==="shop"?<><strong>{r.name} · {r.city}</strong><p>Active team memberships · {r.team}</p></>:
        <><time dateTime={r.starts_at}>{new Date(r.starts_at).toLocaleString("en-US",{timeZone:"America/New_York"})} ET</time><p>{r.status}</p></>}
      </article>):<p>No records to display.</p>}
    <p>This view is read-only.</p>
  </main>;
}
