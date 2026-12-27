"use client";

import Image, { type ImageProps } from "next/image";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";

export const PhotoViewer = createContext<string | undefined>(undefined);
const storage = "https://xtgothygxfdiifolfxwa.supabase.co";
const prefix = "/storage/v1/object/sign/client-community/";
const immutable = /^[a-f0-9-]{36}\/(?:avatar-)?[a-f0-9-]{36}\.webp$/;
const maxFile = 512 * 1024;
const maxBytes = 3 * maxFile;
const ttl = 45_000;

// A fresh authenticated snapshot must still contain a signed reference.
// The lookup key contains neither a query string nor a bearer token.
export function photoKey(viewer: string | undefined, src: ImageProps["src"]) {
  if (!viewer || typeof src !== "string" || !src.startsWith(storage + prefix)) return;
  try {
    const url = new URL(src);
    if (url.origin !== storage || !url.pathname.startsWith(prefix) || !url.searchParams.get("token")) return;
    const path = url.pathname.slice(prefix.length);
    if (immutable.test(path)) return JSON.stringify([viewer, path]);
  } catch { /* Native image handling for unsupported formats. */ }
}

export function createPhotoPool() {
  const items = new Map<string, { bytes: Blob; until: number; timer: ReturnType<typeof setTimeout> }>();
  const pending = new Map<string, Promise<Blob>>();
  let size = 0;
  function remove(key: string) {
    const item = items.get(key);
    if (!item) return;
    clearTimeout(item.timer);
    size -= item.bytes.size;
    items.delete(key);
  }
  async function download(key: string, src: string) {
    const result = await fetch(src, {
      credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(4000),
    });
    const length = Number(result.headers.get("content-length"));
    if (!result.ok || result.headers.get("content-type")?.split(";")[0] !== "image/webp" ||
        !Number.isSafeInteger(length) || length <= 0 || length > maxFile) {
      await result.body?.cancel();
      throw Error("Use native image loading");
    }
    const bytes = await result.blob();
    if (!bytes.size || bytes.size > maxFile) throw Error("Invalid photo size");
    while (size + bytes.size > maxBytes || items.size >= 16) remove(items.keys().next().value!);
    size += bytes.size;
    items.set(key, { bytes, until: Date.now() + ttl, timer: setTimeout(() => remove(key), ttl) });
    return bytes;
  }
  return {
    get(key: string, src: string) {
      const hit = items.get(key);
      if (hit && hit.until > Date.now()) return Promise.resolve(hit.bytes);
      remove(key);
      const task = pending.get(key);
      if (task) return task;
      if (pending.size >= 4) return Promise.reject(Error("Use native image loading"));
      const fresh = download(key, src).finally(() => pending.delete(key));
      pending.set(key, fresh);
      return fresh;
    },
    remove,
  };
}

const pool = createPhotoPool();
const subscribe = () => () => {};
const ready = () => true;
const server = () => false;

export function DashboardPhoto(props: ImageProps) {
  const viewer = useContext(PhotoViewer);
  const interactive = useSyncExternalStore(subscribe, ready, server);
  // Leave server-rendered and already-hydrating images with the native loader.
  const [clientMount] = useState(interactive);
  const id = clientMount && photoKey(viewer, props.src);
  if (!id || typeof props.src !== "string" || typeof URL.createObjectURL !== "function") {
    return <Image {...props} alt={props.alt} />;
  }
  return <PrivatePhoto key={id} {...props} src={props.src} identity={id} />;
}

function PrivatePhoto({ identity, ...props }: ImageProps & { identity: string; src: string }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string>();
  const [native, fallback] = useState(false);
  const eager = props.loading === "eager";
  const src = props.src;
  useEffect(() => {
    if (native) return;
    let live = true;
    let object: string | undefined;
    let observer: IntersectionObserver | undefined;
    function start() {
      observer?.disconnect();
      pool.get(identity, src).then(bytes => {
        if (live) {
          object = URL.createObjectURL(bytes);
          setUrl(object);
        }
      }).catch(() => { if (live) fallback(true); });
    }
    if (eager || !anchor.current || typeof IntersectionObserver === "undefined") start();
    else {
      observer = new IntersectionObserver(entries => {
        if (entries.some(item => item.isIntersecting)) start();
      }, {rootMargin: "320px"});
      observer.observe(anchor.current);
    }
    return () => {
      live = false;
      observer?.disconnect();
      if (object) URL.revokeObjectURL(object);
    };
  }, [identity, src, eager, native]);
  if (native) return <Image {...props} alt={props.alt} />;
  if (!url) return <span ref={anchor} aria-busy="true" role="img" aria-label={props.alt}
    className={props.className} data-photo-pending=""
    style={{display:"inline-block", width: props.width, maxWidth:"100%", aspectRatio:"1", ...props.style}} />;
  return <Image {...props} alt={props.alt} src={url} unoptimized onError={() => {
    pool.remove(identity);
    fallback(true);
  }} />;
}
