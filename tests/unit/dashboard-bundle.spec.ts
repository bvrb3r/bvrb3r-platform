import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import { dashboardHint, viewHeader } from "@/lib/community/dashboard-hint";
import { stagingRead, type PreparedRead } from "@/lib/auth/staging-inputs";
import { community } from "@/lib/community/server";
import { scopeFor } from "@/lib/community/model";
import { makeMediaResolver, startDashboardTiming } from "@/lib/community/dashboard-read";

const mock=vi.hoisted(()=>({sign:vi.fn(),rpc:vi.fn(), get:vi.fn(), after:vi.fn(), hint:vi.fn()}));
vi.mock("next/headers",()=>({headers:async()=>({get:mock.get}),cookies:async()=>({get:mock.hint})}));
vi.mock("@/lib/supabase/admin",()=>({createSupabaseAdminClient:()=>({rpc:mock.rpc,storage:{from:()=>({createSignedUrls:mock.sign})}})}));
vi.mock("next/server",()=>({after:mock.after}));
vi.mock("@/lib/config/runtime",()=>({isDemoMode:()=>false}));
vi.mock("@/lib/community/photo",()=>({preparePhoto:vi.fn()}));
const actor="d144fd13-cbe9-4266-9671-dfd040dfc7a4";
const other="d144fd13-cbe9-4266-9671-dfd040dfc7a5";
const inputs={
  subject:actor,version:1,eligibility:"eligible",operatorAbsent:true,controlAbsent:true,
  profile:{id:actor,role:"client_user",primary_onboarding_role:"client",onboarding_state:"active",
    full_name:null,email:null,phone:null,phone_verified_at:"ok"},
  client:{id:other,profile_id:actor,reference_code:null}
};
function prepared():PreparedRead {
  return {subject:actor,view:"home",queryMs:20,queueMs:1,
    payload:{gate:"eligible",portraits:[],snapshot:{posts:[],feedMore:false,feedNext:false}}};
}
beforeEach(()=>{
  vi.resetAllMocks();
  vi.stubEnv("VERCEL_ENV","preview");
  vi.stubEnv("VERCEL_GIT_COMMIT_REF","staging/client-first-20261221");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://xtgothygxfdiifolfxwa.supabase.co");
});
afterEach(()=>vi.unstubAllEnvs());

describe("private staging reads",()=>{
  const base="https://preview.invalid/dashboard/client";
  it.each(["?view=home&id=3","?view=discover&q=test","?page=1","?view=settings","?view=inbox&view=create","/edit"])("excludes %s",suffix=>{
    expect(dashboardHint("GET",new URL(base+suffix))).toBeNull();
  });
  it("does not turn a write into a bundled read",()=>{
    expect(dashboardHint("POST",new URL(base))).toBeNull();
    expect(dashboardHint("GET",new URL(base))).toBe("home");
  });
  it.each(["home","discover","activity","notifications","profile","inbox","create"] as const)("combines one %s read",async view=>{
    expect(dashboardHint("GET",new URL(base+"?view="+view))).toBe(view);
    mock.get.mockReturnValue(view);
    const payload={gate:"eligible",portraits:[],snapshot:{posts:[],feedMore:false,feedNext:false}};
    mock.rpc.mockReturnValue({abortSignal:async()=>({data:{inputs,view,payload}})});
    const read=await stagingRead(actor);
    expect(mock.get).toHaveBeenCalledWith(viewHeader);
    expect(mock.rpc).toHaveBeenCalledWith("staging_dashboard_bundle_v1",{subject_id:actor,destination:view});
    const result=await community(actor,"read",null,"",undefined,scopeFor(view),undefined,undefined,[],
      view,startDashboardTiming(100),["home","discover"].includes(view)?"":undefined,read?.prepared);
    expect(result.posts).toEqual([]);
    expect(result).not.toBe(payload.snapshot);
    expect(mock.rpc).toHaveBeenCalledTimes(1);
  });
  it("does not trust a bundle for a different viewer or destination",async()=>{
    mock.get.mockReturnValue("home");
    mock.rpc.mockReturnValue({abortSignal:async()=>({data:{inputs,view:"home",payload:{}}})});
    await expect(stagingRead(other)).rejects.toThrow("Unexpected staging subject");
    mock.get.mockReturnValue("inbox");
    await expect(stagingRead(actor)).rejects.toThrow("Invalid dashboard bundle");
  });
  it("fails closed on a transport error without replay",async()=>{
    mock.get.mockReturnValue("home");
    mock.rpc.mockReturnValue({abortSignal:async()=>({error:{}})});
    await expect(stagingRead(actor)).rejects.toThrow("lookup unavailable");
    expect(mock.rpc).toHaveBeenCalledTimes(1);
  });
  it.each(["subject","view","prefix","term","page","write","outside preview"])("rejects stale reuse for %s",async kind=>{
    if(kind==="outside preview")vi.stubEnv("VERCEL_ENV","production");
    await expect(community(kind==="subject"?other:actor,kind==="write"?"delete":"read",null,"",undefined,
        scopeFor("home",null,kind==="page"?1:0,kind==="term"?"term":""),
        undefined,undefined,[],kind==="view"?"discover":"home",startDashboardTiming(10),
        kind==="prefix"?"abc":"",prepared())).rejects.toThrow("mismatch");
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it("coalesces identical authorized paths only for one viewer and expires the original link",async()=>{
    let clock=0;
    const sign=vi.fn(async(paths:string[])=>paths.map(path=>({path,signedUrl:"link"+clock})));
    const resolver=makeMediaResolver(()=>clock,150000);
    const read=(id:string)=>resolver(id,["x"],sign,startDashboardTiming(0));
    await Promise.all([read(actor),read(actor),read(other)]);
    expect(sign).toHaveBeenCalledTimes(2);
    clock=149999;
    expect((await read(actor)).get("x")).toBe("link0");
    clock=150000;
    expect((await read(actor)).get("x")).toBe("link150000");
    expect(sign).toHaveBeenCalledTimes(3);
  });
  it("clears a rejected in-flight signing request",async()=>{
    const resolver=makeMediaResolver();
    const issue=vi.fn().mockRejectedValueOnce(Error("fail")).mockResolvedValueOnce([{path:"x",signedUrl:"ok"}]);
    const read=()=>resolver(actor,["x"],issue,startDashboardTiming(0));
    await expect(read()).rejects.toThrow("fail");
    expect((await read()).get("x")).toBe("ok");
  });
  it.each([false,true,undefined,"false"])("respects explicit empty queue evidence (%s)",async cleanupPending=>{
    const data:PreparedRead={...prepared(),view:"profile",
      payload:{gate:"eligible",portraits:[],snapshot:{posts:[]},cleanupPending}};
    await community(actor,"read",null,"",undefined,scopeFor("profile"),undefined,undefined,[],
      "profile",startDashboardTiming(0),undefined,data);
    expect(mock.after).toHaveBeenCalledTimes(cleanupPending===false?0:1);
    expect(mock.rpc).not.toHaveBeenCalled();
  });
});

describe("request-local layout evidence", () => {
  const evidence={version:1,subject:actor,noEntitlements:true,noBalanceLines:true};
  it.each([
    [evidence,true],
    [{...evidence,subject:other},false],
    [{...evidence,version:2},false],
    [{...evidence,noBalanceLines:false},false],
    [{...evidence,noEntitlements:false},false],
    [{...evidence,noBalanceLines:"true"},false],
    [undefined,false]
  ] as const)("only accepts an explicit empty read for the authenticated subject %#",async(layoutRead,expected)=>{
    mock.get.mockReturnValue("discover");
    const data={inputs,view:"discover",payload:prepared().payload,layoutRead};
    mock.rpc.mockReturnValue({abortSignal:async()=>({data})});
    const read=await stagingRead(actor);
    expect(read?.emptyLayout).toBe(expected);
    expect(read?.prepared?.payload).not.toHaveProperty("layoutRead");
  });
  it("does not issue preview reads outside the isolated branch",async()=>{
    vi.stubEnv("VERCEL_ENV","production");
    expect(await stagingRead(actor)).toBeNull();
    expect(mock.rpc).not.toHaveBeenCalled();
  });
});

describe("foreground dashboard reads", () => {
  it.each(["home","profile","discover","activity","inbox","notifications","create"])("limits hints for %s",async view=>{
    mock.get.mockImplementation(k=>k===viewHeader?view:"empty");
    mock.hint.mockReturnValue({value:"tag"});
    const data={inputs,view,payload:prepared().payload};
    mock.rpc.mockReturnValue({abortSignal:async()=>({data})});
    expect((await stagingRead(actor))?.prepared?.photoHints)
      .toBe(["home","profile","discover"].includes(view)?"tag":undefined);
    mock.get.mockImplementation(k=>k===viewHeader?view:"document");
    expect((await stagingRead(actor))?.prepared?.photoHints).toBeUndefined();
  });
});

it("serializes database work per preview instance for overlapping requests and keeps their results independent", async()=>{
  mock.get.mockReturnValue("home");
  let live=0, peak=0;
  mock.rpc.mockImplementation(()=>({abortSignal:async()=>{
    peak=Math.max(peak, ++live);
    await new Promise(r=>setTimeout(r,5));
    live--;
    return {data:{inputs,view:"home",payload:prepared().payload}};
  }}));
  const rows=await Promise.all(Array.from({length:7},()=>stagingRead(actor)));
  expect(peak).toBe(1);
  expect(mock.rpc).toHaveBeenCalledTimes(7);
  expect(new Set(rows.map(r=>r?.prepared?.payload)).size).toBe(7);
});

describe("freshly authorized WebP reuse",()=>{
  it.each([["","webp",210000],["avatar-","webp",210000],["","mp4",150000],["draft-","webp",150000]] as const)(
    "leaves delivery time for %s*.%s", async(prefix,ext,deadline)=>{
      let clock=0;
      const path=actor+"/"+prefix+other+"."+ext;
      const resolver=makeMediaResolver(()=>clock,900000);
      const issue=vi.fn(async(paths:string[])=>paths.map(key=>({path:key,signedUrl:"issued-"+clock})));
      const read=(viewer:string,paths:string[])=>resolver(viewer,paths,issue,startDashboardTiming(0));
      expect((await read(actor,[path])).get(path)).toBe("issued-0");
      clock=deadline-1;
      expect((await read(actor,[])).size).toBe(0);
      expect((await read(other,[path])).get(path)).toBe("issued-"+clock);
      expect((await read(actor,[path])).get(path)).toBe("issued-0");
      clock=deadline;
      expect((await read(actor,[path])).get(path)).toBe("issued-"+clock);
      expect(issue).toHaveBeenCalledTimes(3);
    }
  );
});

describe("slow dashboard media",()=>{
  it("retains one authorized signing operation and the real images on Discover",async()=>{
    vi.useFakeTimers();
    try {
      const media=actor+"/"+other+".webp";
      const portrait=actor+"/avatar-"+other+".webp";
      const payload={gate:"eligible",portraits:[{id:actor,profile_photo_url:portrait}],
        snapshot:{posts:[{author:actor,media,photos:[]}],feedMore:false,feedNext:false}};
      const data:PreparedRead={...prepared(),view:"discover",payload};
      let complete!:(res:unknown)=>void;
      mock.sign.mockImplementation(()=>new Promise(resolve=>{complete=resolve;}));
      const read=()=>community(actor,"read",null,"",undefined,scopeFor("discover"),undefined,undefined,[],
        "discover",startDashboardTiming(0),"",data);
      const first=read();
      await vi.advanceTimersByTimeAsync(126);
      const post=(await first).posts[0]!;
      expect(post.media).toMatch(/^\/api\/community\/feed\?homePhoto=[a-f0-9]{32}&from=discover$/);
      expect(post.avatar).toMatch(/^\/api\/community\/feed\?homePhoto=[a-f0-9]{32}&from=discover$/);
      expect(post.avatar).not.toBe(post.media);
      expect(mock.sign).toHaveBeenCalledOnce();
      expect(new Set(mock.sign.mock.calls[0][0])).toEqual(new Set([portrait,media]));
      expect(mock.after).toHaveBeenCalledTimes(2);
      complete({data:[{path:media,signedUrl:"photo"},{path:portrait,signedUrl:"avatar"}]});
      await Promise.all(mock.after.mock.calls.map(call=>call[0]));
      const second=(await read()).posts[0]!;
      expect(second.media).toBe("photo");
      expect(second.avatar).toBe("avatar");
      expect(mock.sign).toHaveBeenCalledOnce();
    } finally {vi.useRealTimers();}
  });
});
