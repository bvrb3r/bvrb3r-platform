"use client";

// Ephemeral, opt-in browser-only diagnostics. No user IDs, post IDs, message
// content, query strings, or network telemetry are collected or transmitted.
// The exact isolated staging database is required, even for the opt-in switch.
const staging = "https://xtgothygxfdiifolfxwa.supabase.co";
const surfaceNames = new Set(["home","discover","create","activity","profile","notifications","inbox"]);
type Sample = { action: string; ms: number };
const samples: { nextFrame: Sample[]; routes: Sample[]; eventTiming: Sample[] } = { nextFrame: [], routes: [], eventTiming: [] };
let listening = false;
let enabled = false;
let pendingRoute: { view: string; started: number } | undefined;

function add(bucket: keyof typeof samples, action: string, duration: number) {
  if (!Number.isFinite(duration) || duration < 0) return;
  samples[bucket].push({action,ms:Math.round(duration)});
  if (samples[bucket].length > 160) samples[bucket].shift();
  document.documentElement.dataset.socialQaMetrics = JSON.stringify(samples);
}

function route(href: string, origin: string): string | undefined {
  try {
    const url = new URL(href, origin);
    if (url.origin !== origin || url.pathname !== "/dashboard/client") return;
    const view = url.searchParams.get("view") || "home";
    return surfaceNames.has(view) ? view : undefined;
  } catch {return;}
}

function actionName(element: Element): string {
  const label = element.getAttribute("aria-label") || "";
  const text = element.textContent?.trim() || "";
  if (/^(Like|Unlike) post by /i.test(label)) return "like";
  if (/^(Save|Unsave) post by /i.test(label)) return "save";
  if (/^Comment on post by /i.test(label)) return "comment-focus";
  if (/^Share post by /i.test(label)) return "share";
  if (text === "Quote") return "quote";
  if (text === "Post") return "comment-submit";
  if (text === "Publish") return "publish";
  if (text === "Send") return "message-send";
  if (text === "Search" || label === "Search") return "search";
  if (/^Follow |^Unfollow /i.test(label)) return "follow";
  return "other-control";
}

export function enableSocialQaMetrics() {
  if (typeof window === "undefined" || process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") !== staging) return;
  try {
    const option = new URLSearchParams(location.search).get("qaMetrics");
    if (option === "0") {
      sessionStorage.removeItem("social-qa-metrics");
      enabled=false;
      pendingRoute=undefined;
      for (const bucket of Object.values(samples)) bucket.length=0;
      delete document.documentElement.dataset.socialQaMetrics;
    }
    if (option === "1") sessionStorage.setItem("social-qa-metrics", "1");
    if (sessionStorage.getItem("social-qa-metrics") !== "1") return;
  } catch {return;}
  enabled=true;
  if (listening) return;
  listening = true;
  document.addEventListener("click", event => {
    if (!enabled || location.pathname!=="/dashboard/client" || !(event.target instanceof Element)) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const control = event.target.closest("a,button,summary");
    if (!control || !control.closest("main,header,nav")) return;
    const started = performance.now();
    const destination = control.matches("header a,nav a") && control.getAttribute("href");
    const view = destination ? route(destination, location.origin) : undefined;
    if (view && route(location.href,location.origin)!==view) pendingRoute = {view,started};
    const action = view ? "navigation-"+view : actionName(control);
    requestAnimationFrame(() => requestAnimationFrame(() => {if(enabled)add("nextFrame",action,performance.now()-started)}));
  }, true);
  try {
    const observer = new PerformanceObserver(list => {
      if (!enabled || location.pathname!=="/dashboard/client") return;
      for (const entry of list.getEntries()) {
        if (entry.name === "click" || entry.name === "pointerdown" || entry.name === "keydown") add("eventTiming",entry.name,entry.duration);
      }
    });
    observer.observe({type:"event",durationThreshold:16} as PerformanceObserverInit);
  } catch { /* Unsupported browsers still provide next-frame and route samples. */ }
}

export function recordSocialQaPageReady(view: string) {
  if (!enabled || !pendingRoute || pendingRoute.view !== view) return;
  const sample = pendingRoute;
  // A streamed screen can commit before the browser updates its history.
  // Retain the original click time. A later navigation invalidates this
  // observation even when it targets the same screen.
  const finish = (remaining: number) => {
    if (!enabled || pendingRoute !== sample) return;
    if (route(location.href, location.origin) !== view) {
      if (remaining > 0) requestAnimationFrame(() => finish(remaining - 1));
      return;
    }
    pendingRoute = undefined;
    add("routes", view, performance.now() - sample.started);
  };
  requestAnimationFrame(() => requestAnimationFrame(() => finish(16)));
}
