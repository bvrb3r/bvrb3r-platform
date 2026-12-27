import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LimitSocialPrefetch, SocialLink, primaryDestination } from "@/components/client-experience/social-link";

vi.mock("next/link", () => ({
  default: ({ prefetch }: { prefetch?: boolean }) => <span>{String(prefetch)}</span>,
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
