"use client";

import { useEffect, useRef, useState } from "react";
import type { Entry } from "@/lib/community/model";

export type Chunk = { posts: Entry[]; more: boolean; next: boolean };
type PagerProps = {
  viewer: string;
  view: string;
  term: string;
  page: number;
  prefix: string;
  busy: boolean;
  accept: (chunk: Chunk) => void;
  denied: () => void;
};

function validChunk(data: unknown, prefix: string): data is Chunk {
  if (!data || typeof data !== "object") return false;
  const { posts, more, next } = data as Partial<Chunk>;
  if (!Array.isArray(posts) || typeof more !== "boolean" || typeof next !== "boolean") return false;
  const prior = prefix ? prefix.split(",") : [];
  const ids = new Set(prior);
  let count = 0;
  for (const p of posts) {
    if (!p || typeof p.id !== "string" || !p.id || ids.has(p.id) || typeof p.body !== "string" ||
        typeof p.story !== "boolean" || !Array.isArray(p.replies) || !p.badges || (prefix && p.story)) return false;
    ids.add(p.id);
    if (!p.story) count++;
  }
  return ids.size <= 30 && count <= (prefix ? 6 : 3) && (!more || count > 0);
}

// The parent keys this component by viewer, view, search, logical page and prefix.
// Each change cancels the previous read. Only a new scroll or button press starts a read.
export function FeedPager({viewer, view, term, page, prefix, busy, accept, denied}: PagerProps) {
  const button = useRef<HTMLButtonElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [state, setState] = useState<"idle" | "waiting" | "retry" | "changed">("idle");
  useEffect(() => {
    if (busy) setState(current => current === "waiting" ? "idle" : current);
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [busy, viewer, view, term, page, prefix]);

  async function load() {
    if (busy || pending.current || state === "changed" || state === "waiting") return;
    const request = new AbortController();
    pending.current = request;
    setState("waiting");
    const timer = setTimeout(() => request.abort(), 12000);
    try {
      const response = await fetch("/api/community/feed", {
        method: "GET", credentials: "same-origin", redirect: "error", cache: "no-store", signal: request.signal,
        headers: {
          "X-Feed-Viewer": viewer, "X-Feed-View": view, "X-Feed-Page": String(page),
          "X-Feed-Term": encodeURIComponent(term), "X-Feed-Prefix": prefix,
        },
      });
      if (pending.current !== request) return;
      if (response.status === 401 || response.status === 403) { denied(); return; }
      if (response.status === 409) { setState("changed"); return; }
      if (!response.ok) throw Error();
      const chunk: unknown = await response.json();
      if (pending.current !== request) return;
      if (request.signal.aborted || !validChunk(chunk, prefix)) throw Error();
      accept(chunk);
      setState("idle");
    } catch {
      if (pending.current === request) setState("retry");
    } finally {
      clearTimeout(timer);
      if (pending.current === request) pending.current = null;
    }
  }

  useEffect(() => {
    if (busy || state !== "idle") return;
    let frame = 0;
    let lastTop = button.current?.getBoundingClientRect().top ?? Infinity;
    const check = () => {
      frame = 0;
      if (document.hidden || !button.current) return;
      const top = button.current.getBoundingClientRect().top;
      const approaching = top < lastTop;
      lastTop = top;
      if (approaching && top < window.innerHeight + 300) void load();
    };
    const scroll = () => { if (!frame) frame = requestAnimationFrame(check); };
    window.addEventListener("scroll", scroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener("scroll", scroll, true);
      cancelAnimationFrame(frame);
    };
  });

  if (state === "changed") return <>
    <span role="status">This feed changed. Refresh to see the latest posts.</span>
    <button onClick={() => window.location.reload()}>Refresh feed</button>
  </>;
  return <>
    {state === "retry" && <span role="alert">Could not load more posts.</span>}
    <button type="button" ref={button} disabled={busy || state === "waiting"} onClick={load}>
      {state === "waiting" ? "Loading posts…" : state === "retry" ? "Retry loading posts" : "Load more posts"}
    </button>
  </>;
}
