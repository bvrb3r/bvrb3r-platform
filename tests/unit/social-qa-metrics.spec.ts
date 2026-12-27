import { afterEach, describe, expect, it, vi } from "vitest";
import { enableSocialQaMetrics, recordSocialQaPageReady } from "@/components/client-experience/social-qa-metrics";

describe("opt-in staging browser diagnostics", () => {
  afterEach(() => {
    history.replaceState(null,"","/dashboard/client?qaMetrics=0");
    enableSocialQaMetrics();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    document.body.innerHTML="";
    sessionStorage.clear();
  });
  it("captures only coarse timing categories on the isolated staging project and can be disabled", () => {
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {cb(performance.now());return 1;});
    history.replaceState(null,"","/dashboard/client?qaMetrics=1");
    document.body.innerHTML='<nav><a href="/dashboard/client?view=discover">Discover</a></nav><main><button aria-label="Like post by Private Member">Like</button></main>';
    const button=document.querySelector("button")!;
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://production.example.test");
    enableSocialQaMetrics();
    button.click();
    expect(document.documentElement.dataset.socialQaMetrics).toBeUndefined();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://xtgothygxfdiifolfxwa.supabase.co");
    enableSocialQaMetrics();
    button.click();
    const link=document.querySelector("a")!;
    link.addEventListener("click",event=>event.preventDefault());
    link.click();
    history.replaceState(null,"","/dashboard/client?view=discover");
    recordSocialQaPageReady("discover");
    const metrics=JSON.parse(document.documentElement.dataset.socialQaMetrics!);
    expect(metrics.nextFrame.map((sample:{action:string})=>sample.action)).toEqual(["like","navigation-discover"]);
    expect(metrics.routes[0].action).toBe("discover");
    expect(document.documentElement.dataset.socialQaMetrics).not.toContain("Private Member");
    history.replaceState(null,"","/dashboard/client?qaMetrics=0");
    enableSocialQaMetrics();
    button.click();
    expect(document.documentElement.dataset.socialQaMetrics).toBeUndefined();
  });
  function startNavigation() {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://xtgothygxfdiifolfxwa.supabase.co");
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame",(cb: FrameRequestCallback)=>frames.push(cb));
    history.replaceState(null,"","/dashboard/client?qaMetrics=1");
    document.body.innerHTML='<nav><a href="/dashboard/client?view=discover">Discover</a><a href="/dashboard/client?view=profile">Profile</a></nav>';
    const links=document.querySelectorAll("a");
    links.forEach(link=>link.addEventListener("click",event=>event.preventDefault()));
    enableSocialQaMetrics();
    links[0].click();
    recordSocialQaPageReady("discover");
    return {
      next:()=>frames.splice(0).forEach(f=>f(performance.now())),
      samples:()=>JSON.parse(document.documentElement.dataset.socialQaMetrics||'{"routes":[]}').routes,
      links,
    };
  }
  it("includes the entire history delay when a streamed screen commits early",()=>{
    vi.useFakeTimers({toFake:["performance"]});
    try {
      const nav=startNavigation();
      nav.next();nav.next();
      expect(nav.samples()).toEqual([]);
      vi.advanceTimersByTime(586);
      history.replaceState(null,"","/dashboard/client?view=discover");
      nav.next();nav.next();
      expect(nav.samples()).toEqual([{action:"discover",ms:586}]);
    } finally { vi.useRealTimers(); }
  });
  it("drops stale attempts when another destination is selected",()=>{
    const nav=startNavigation();
    nav.next();nav.next();
    nav.links[1].click();
    history.replaceState(null,"","/dashboard/client?view=discover");
    nav.next();nav.next();
    expect(nav.samples()).toEqual([]);
    history.replaceState(null,"","/dashboard/client?view=profile");
    recordSocialQaPageReady("profile");
    nav.next();nav.next();
    expect(nav.samples().map((x:{action:string})=>x.action)).toEqual(["profile"]);
  });
  it("never synthesizes a success for an uncommitted URL",()=>{
    const nav=startNavigation();
    for(let n=0;n<24;n++) nav.next();
    history.replaceState(null,"","/dashboard/client?view=discover");
    nav.next();
    expect(nav.samples()).toEqual([]);
  });
});
