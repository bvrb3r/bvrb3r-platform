// Run only on the protected QA preview. No signups, uploads or messages.
import {createClient} from "@supabase/supabase-js";
import assert from "node:assert/strict";
const url = "https://xtgothygxfdiifolfxwa.supabase.co";
assert.equal(process.env.VERCEL_ENV, "preview");
assert.equal(process.env.VERCEL_GIT_COMMIT_REF, "staging/client-first-20261221");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, ""), url);
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: {persistSession:false, autoRefreshToken:false}
});
const emails = ["andre","nia","malik","imara","jordan","simone"].map(name=>"phillip.mcgee+b3qa-"+name+"@bvrb3r.com");
const {data: fixtures,error} = await db.from("profiles").select("id").in("email",emails);
assert.ok(!error && fixtures?.length === 6, "Need all six QA profiles");
const views = ["home","discover","profile","studio","topic","following","clips","saved"];
const times = [];
const percentile = values => [...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1];
let failed=0;
for (const width of [6,12,24,32,6,12,24]) {
  const offset=times.length;
  const durations=[];
  for (let wave=0;wave<8;wave++) {
    const jobs=Array.from({length:width},async (_,i)=>{
      const a=fixtures[i%6].id;
      const surface=views[(wave+Math.floor(i/6))%views.length];
      const start=performance.now();
      const result=await db.rpc("user_social_v3",{a,op:"read",surface,...(surface==="topic"?{term:"barberculture"}:{})})
        .abortSignal(AbortSignal.timeout(12000));
      const elapsed=performance.now()-start;
      times.push(elapsed);
      durations.push(elapsed);
      assert.ok(!result.error && Array.isArray(result.data?.posts) && !result.data.error);
      if(surface==="profile") assert.ok(result.data.person?.id===a);
    });
    failed+=(await Promise.allSettled(jobs)).filter(r=>r.status==="rejected").length;
  }
  console.log("[social-qa] parallel",width,"total",times.length,"failed",failed,"p95 ms",Math.round(percentile(times.slice(offset))),"max ms", Math.round(Math.max(...durations)));
  assert.equal(failed,0);
}
times.sort((a,b)=>a-b);
console.log("[social-qa] read p95 ms",Math.round(times[Math.ceil(times.length*.95)-1]));
