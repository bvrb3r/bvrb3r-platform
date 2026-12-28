import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { act, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientCommunity } from "@/components/client-experience/client-community";
import type { Community, Entry } from "@/lib/community/model";

// Synthetic fixtures; this suite never requires credentials or remote services.
vi.mock("@/components/client-experience/social-signals", () => ({ resetDashboardSignals: () => {}, subscribeToSignals: () => () => {} }));
const drafts = vi.hoisted(() => ({readDraft: vi.fn().mockResolvedValue(undefined), forgetDraft: vi.fn(), rememberDraft: vi.fn()}));
vi.mock("@/components/client-experience/upload-draft", () => drafts);

const badges = { barber: false, shop: false };
const post: Entry = {
  id: "sample-post", author: "other", name: "Reviewer", mine: false, badges,
  created: "2026-12-22T10:00:00Z", body: "A sample culture post", story: false, media: null,
  following: true, liked: false, likes: 4, saved: false, replies: [],
};
const data: Community = { badges, posts: [post], requests: {}, events: [], hidden: [] };

afterEach(() => { vi.unstubAllGlobals(); });

describe("First paint before social forms are interactive", () => {
  it.each([
    ["create", "textarea[name=body]", "Publish"],
    ["home", "input[id^=reply-]", "Post"],
  ])("keeps the %s composer inert until its handlers are ready", async (view, selector, action) => {
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    const app = <ClientCommunity viewerId="synthetic-viewer" name="Sample Member" view={view} initial={data} />;
    const host = document.createElement("div");
    host.innerHTML = renderToString(app);
    document.body.appendChild(host);
    const field = () => host.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    const submit = () => [...field().form!.querySelectorAll("button")].find(b => b.textContent?.trim() === action)!;
    let root: ReturnType<typeof hydrateRoot> | undefined;
    const issues: unknown[] = [];
    try {
      expect(field()).toBeDisabled();
      expect(field().placeholder).toMatch(/^Preparing/);
      expect(submit()).toBeDisabled();
      expect(field().form).toHaveAttribute("aria-busy", "true");
      await act(async () => { root = hydrateRoot(host, app, { onRecoverableError: e => issues.push(e) }); });
      expect(issues).toEqual([]);
      expect(field()).toBeEnabled();
      expect(field().placeholder).not.toMatch(/^Preparing/);
      expect(submit()).toBeEnabled();
      expect(field().form).not.toHaveAttribute("aria-busy", "true");
      fireEvent.change(field(), {target: {value: "Synthetic composer text"}});
      expect(field().value).toBe("Synthetic composer text");
      expect(send).not.toHaveBeenCalled();
    } finally {
      await act(async () => root?.unmount());
      host.remove();
    }
  });
});
