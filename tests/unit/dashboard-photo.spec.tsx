import { pictureTag } from "@/lib/community/photo-hints";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { render, waitFor } from "@testing-library/react";
import { createPhotoPool, DashboardPhoto, PhotoViewer, photoKey, syncPhotoHints } from "@/components/client-experience/dashboard-photo";

const id = "a1234567-1234-1234-1234-123456781234";
const src = "https://xtgothygxfdiifolfxwa.supabase.co/storage/v1/object/sign/client-community/" + id + "/" + id + ".webp?token=fixture";
const image = (length=8) => new Response(new Uint8Array(length), {
  headers: { "Content-Type": "image/webp", "Content-Length": String(length) },
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("viewer-scoped compressed photos", () => {
  it("restricts reuse to immutable, referenced assets, without retaining query parameters in keys", () => {
    const key = photoKey("one", src);
    expect(key).toBeTruthy();
    expect(key).not.toContain("fixture");
    expect(photoKey("one",src.replace("fixture","second"))).toBe(key);
    expect(photoKey("two",src)).not.toBe(key);
    expect(photoKey("one",src.replace(id+".webp","avatar-"+id+".webp"))).toBeTruthy();
    for(const test of [src.split("?")[0],src.replace("https:","http:"),src.replace("webp","mp4"),
        src.replace("supabase.co","example.test"),src.replace(id+".webp","mutable.webp")]) {
      expect(photoKey("one",test)).toBeUndefined();
    }
    expect(photoKey(undefined,src)).toBeUndefined();
  });
  it("coalesces concurrent reads and expires at a fixed deadline", async () => {
    vi.useFakeTimers();
    const get=vi.fn(async()=>image());
    vi.stubGlobal("fetch",get);
    const pool=createPhotoPool();
    await Promise.all([pool.get("a",src),pool.get("a",src)]);
    vi.advanceTimersByTime(44999);
    await pool.get("a",src);
    expect(get).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1);
    await pool.get("a",src);
    expect(get).toHaveBeenCalledTimes(2);
  });
  it("evicts to stay below the byte budget and rejects oversized responses", async () => {
    const get=vi.fn(async()=>image(524288));
    vi.stubGlobal("fetch",get);
    const pool=createPhotoPool();
    for(const key of ["a","b","c","d","a"]) await pool.get(key,src);
    expect(get).toHaveBeenCalledTimes(5);
    get.mockResolvedValueOnce(image(524289));
    await expect(pool.get("large",src)).rejects.toThrow();
    await expect(pool.get("large",src)).resolves.toBeTruthy();
  });
  it("keeps the original URL on first paint and outside the preview",()=>{
    const item=<DashboardPhoto src={src} width={50} height={50} alt="portrait" unoptimized/>;
    expect(renderToStaticMarkup(<PhotoViewer.Provider value="demo">{item}</PhotoViewer.Provider>)).toContain(src);
    const result=render(item);
    expect(result.getByAltText("portrait")).toHaveAttribute("src",src);
    result.unmount();
  });
  it("releases object URLs on unmount and falls back to native loading on network failure",async()=>{
    const made=vi.fn(()=>"blob:fixture"), released=vi.fn();
    vi.stubGlobal("URL",class extends URL {static createObjectURL=made;static revokeObjectURL=released;});
    const request=vi.fn(async()=>image()).mockRejectedValueOnce(Error("offline"));
    vi.stubGlobal("fetch",request);
    const show=()=>render(<PhotoViewer.Provider value="demo"><DashboardPhoto src={src} loading="eager" width={50} height={50} alt="photo" unoptimized/></PhotoViewer.Provider>);
    const first=show();
    await waitFor(()=>expect(first.getByAltText("photo")).toHaveAttribute("src",src));
    first.unmount();
    const second=show();
    await waitFor(()=>expect(second.getByAltText("photo")).toHaveAttribute("src","blob:fixture"));
    second.unmount();
    expect(released).toHaveBeenCalledWith("blob:fixture");
  });
});

it("maps every cached photo to the server fingerprint without exporting its URL", async()=>{
  const key=photoKey("viewer",src)!;
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key));
  const tag=Array.from(new Uint8Array(bytes,0,16),x=>x.toString(16).padStart(2,"0")).join("");
  expect(tag).toBe(pictureTag("viewer",id+"/"+id+".webp"));
  expect(tag).not.toContain("fixture");
});

it("keeps a mismatched or expired photo hint on the authorized retrieval path",async()=>{
  const pool=createPhotoPool();
  const fetcher=vi.fn();
  vi.stubGlobal("fetch",fetcher);
  await expect(pool.get("stale","/api/community/feed?homePhoto=missing&from=profile")).rejects.toThrow("Recheck");
  expect(fetcher).not.toHaveBeenCalled();
});

it("retires expired hints before the next browser request", async () => {
  const cookie = vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
  const viewer = "isolated";
  const key = photoKey(viewer, src)!;
  const tag = pictureTag(viewer, id+"/"+id+".webp");
  if (!tag) throw Error("Expected an immutable fixture tag");
  vi.stubGlobal("fetch", vi.fn(async()=>image()));
  const pool = createPhotoPool(true);
  await pool.get(key, src);
  await waitFor(() => expect(cookie).toHaveBeenCalledWith(expect.stringContaining(tag)));
  syncPhotoHints("another");
  expect(cookie).toHaveBeenLastCalledWith(expect.stringContaining("Max-Age=0;"));
  syncPhotoHints(viewer);
  expect(cookie).toHaveBeenLastCalledWith(expect.stringContaining(tag));
  pool.remove(key);
  expect(cookie).toHaveBeenLastCalledWith(expect.stringContaining("Max-Age=0;"));
  syncPhotoHints(viewer);
  expect(cookie).toHaveBeenLastCalledWith(expect.stringContaining("Max-Age=0;"));
});
