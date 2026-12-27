import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LimitSocialPrefetch, SocialLink, primaryDestination } from "@/components/client-experience/social-link";

vi.mock("next/link", () => ({
  default: ({ prefetch, onNavigate, children }: { prefetch?: boolean; onNavigate?: () => void; children: React.ReactNode }) =>
    <button onClick={onNavigate}>{String(prefetch)}{children}</button>,
  useLinkStatus: () => ({pending: false}),
}));

describe("bounded preview link requests", () => {
  it.each(["/dashboard/client", "/dashboard/client?view=inbox", "/dashboard/client?view=notifications",
    {pathname:"/dashboard/client",query:{view:"profile"}}] as const)("identifies the primary destination for %s", href => {
      expect(primaryDestination(href)).toBe(true);
  });
  it.each(["?view=member&id=x","/dashboard/client?view=discover&q=one","/dashboard/client?view=home&view=create",
    {pathname:"/dashboard/client",query:{view:"profile",page:2}}] as const)("excludes secondary link %s", href => {
      expect(primaryDestination(href)).toBe(false);
  });
  it("changes the default only inside the isolated preview", () => {
    const item = <SocialLink href="?view=member&id=one">Person</SocialLink>;
    expect(renderToStaticMarkup(item)).toContain("undefined");
    expect(renderToStaticMarkup(<LimitSocialPrefetch.Provider value={true}>{item}</LimitSocialPrefetch.Provider>)).toContain("false");
  });
});

it("avoids speculative authentication on primary links only in preview",()=>{
  const item=<SocialLink href="/dashboard/client">Home</SocialLink>;
  expect(renderToStaticMarkup(item)).toContain("undefined");
  expect(renderToStaticMarkup(<LimitSocialPrefetch.Provider value>{item}</LimitSocialPrefetch.Provider>)).toContain("false");
});

it("renders busy feedback for a confirmed tab navigation even before the router changes",()=>{
  const view=render(<LimitSocialPrefetch.Provider value={true}><SocialLink href="/dashboard/client?view=discover">Discover</SocialLink></LimitSocialPrefetch.Provider>);
  const link=view.getByRole("button");
  expect(link.querySelector("[data-pending]")).toBeNull();
  fireEvent.click(link);
  expect(link.querySelector("[data-pending]")?.textContent).toBe("Loading");
  view.unmount();
});
it("preserves navigation handlers that can cancel a transition",()=>{
  const callback=vi.fn();
  const view=render(<LimitSocialPrefetch.Provider value={true}><SocialLink href="/dashboard/client" onNavigate={callback}>Home</SocialLink></LimitSocialPrefetch.Provider>);
  const link=view.getByRole("button");
  fireEvent.click(link);
  expect(callback).toHaveBeenCalledOnce();
  expect(link.querySelector("[data-pending]")).toBeNull();
  view.unmount();
});
