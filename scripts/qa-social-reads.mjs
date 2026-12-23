// Run only on the protected QA preview. No signups, uploads or messages.
import {createClient} from "@supabase/supabase-js";
import {runFeedRead} from "../lib/community/read-queue.mjs";
import assert from "node:assert/strict";
const url = "https://xtgothygxfdiifolfxwa.supabase.co";
assert.equal(process.env.VERCEL_ENV, "preview");
assert.equal(process.env.VERCEL_GIT_COMMIT_REF, "staging/client-first-20261221");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, ""), url);
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: {persistSession:false, autoRefreshToken:false}
});
const handles = ["andreellis_qa","imaralane_qa","jordancarter_qa","malikreed_qa","niabrooks_qa","shotbysimone","zarabennett_qa"];
const {data: fixtures,error} = await db.from("profiles").select("id").in("public_username",handles);
assert.ok(!error && fixtures?.length === handles.length, "Need all seven QA profiles");
const views = ["home","discover","profile","studio","topic","following","clips","saved"];
const times = [];
const percentile = values => [...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1];
let failed=0;
for (const width of [6,12,24,32,6,12,24,32]) {
  const offset=times.length;
  const durations=[];
  for (let wave=0;wave<8;wave++) {
    const jobs=Array.from({length:width},async (_,i)=>{
      const a=fixtures[i%fixtures.length].id;
      const surface=views[(wave+Math.floor(i/fixtures.length))%views.length];
      const start=performance.now();
      const result=await runFeedRead(()=>db.rpc("user_social_v3",{a,op:"read",surface,subject:null,page_no:0,content:"",target_id:null,media_key:null,...(surface==="topic"?{term:"barberculture"}:{})})
        .abortSignal(AbortSignal.timeout(8000)));
      const elapsed=performance.now()-start;
      times.push(elapsed);
      durations.push(elapsed);
      assert.ok(!result.error && Array.isArray(result.data?.posts) && !result.data.error);
      if(surface==="profile") assert.ok(result.data.person?.id===a);
    });
    failed+=(await Promise.allSettled(jobs)).filter(r=>r.status==="rejected").length;
  }
  console.log("[social-qa] queued clients",width,"total",times.length,"failed",failed,"p95 ms",Math.round(percentile(times.slice(offset))),"max ms", Math.round(Math.max(...durations)));
  assert.equal(failed,0);
  assert.ok(percentile(durations) <= 1000, "Social read p95 exceeded 1 second");
  assert.ok(Math.max(...durations) <= 2000, "A social read exceeded 2 seconds");
}
times.sort((a,b)=>a-b);
console.log("[social-qa] read p95 ms",Math.round(times[Math.ceil(times.length*.95)-1]));
