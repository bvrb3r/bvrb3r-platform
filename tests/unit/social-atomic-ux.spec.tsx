import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientCommunity } from "@/components/client-experience/client-community";
import type { Community, Entry, Person } from "@/lib/community/model";

// Synthetic fixtures; this suite never requires credentials or remote services.
vi.mock("@/components/client-experience/social-signals", () => ({ subscribeToSignals: () => () => {} }));

const badges = { barber: false, shop: false };
const person: Person = {
  id: "other", name: "Reviewer", mine: false, badges, bio: null, city: null, barberId: null,
  shops: [], chat: true, following: true, followsYou: true,
};
const post: Entry = {
  id: "sample-post", author: "other", name: "Reviewer", mine: false, badges,
  created: "2026-12-22T10:00:00Z", body: "A sample culture post", story: false, media: null,
  following: true, liked: false, likes: 4, saved: false, replies: [],
};
const data: Community = { badges, posts: [post], requests: {}, events: [], hidden: [] };
const valid = (value: Community = data) => ({ ok: true, json: async () => value });
function deferred<T>() {
  let resolve!: (value: T) => void;
  return { promise: new Promise<T>(r => { resolve = r; }), resolve };
}
function mount(view: string, initial: Community = data) {
  return render(<ClientCommunity viewerId="synthetic-viewer" name="Sample Member" view={view} initial={initial} />);
}

afterEach(() => vi.unstubAllGlobals());

describe("Atomic social UX: acknowledgement and reconciliation", () => {
  it.each(["unreadable JSON", "incomplete snapshot", "503 service unavailable", "408 request timeout"])("requires verification after a mutation with %s", async kind => {
    const response = deferred<unknown>();
    const send = vi.fn(() => response.promise);
    vi.stubGlobal("fetch", send);
    mount("home");
    const like = screen.getByRole("button", { name: /Like post by Reviewer/ });
    fireEvent.click(like);
    expect(like).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    // A queued independent write must not start after an unconfirmed result.
    fireEvent.click(screen.getByRole("button", { name: /Save post by Reviewer/ }));
    expect(screen.getByRole("button", { name: /Save post by Reviewer/ })).toHaveAttribute("aria-pressed", "true");
    await act(async () => response.resolve(kind.startsWith("503") ? { ok: false, status: 503 }
      : kind.startsWith("408") ? { ok: false, status: 408 } : { ok: true, json: async () => {
        if (kind === "unreadable JSON") throw new SyntaxError("Truncated response");
        return { posts: [] };
      } }));
    expect(await screen.findByRole("button", { name: "Refresh to verify" })).toBeVisible();
    expect(send).toHaveBeenCalledTimes(1);
    expect(like).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /Save post by Reviewer/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("retains visible canonical content when a refresh snapshot is malformed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ posts: [] }) }));
    mount("home");
    // A real online event requests the refresh, but the synthetic transport is deliberately malformed.
    await act(async () => window.dispatchEvent(new Event("online")));
    expect(await screen.findByText(/Refresh failed/)).toBeVisible();
    expect(screen.getByText(post.body)).toBeVisible();
  });

  it("does not allow an older background read to replace a newer local intent", async () => {
    const read = deferred<unknown>();
    const mutate = deferred<unknown>();
    const send = vi.fn((_url: string, options: RequestInit) => {
      return (options.body as FormData).get("op") === "read" ? read.promise : mutate.promise;
    });
    vi.stubGlobal("fetch", send);
    mount("home");
    await act(async () => window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    const like = screen.getByRole("button", { name: /Like post by Reviewer/ });
    fireEvent.click(like);
    expect(like).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    await act(async () => read.resolve(valid({ ...data, posts: [] })));
    expect(like).toBeVisible();
    expect(like).toHaveAttribute("aria-pressed", "true");
    await act(async () => mutate.resolve(valid({ ...data, posts: [{ ...post, liked: true, likes: 5 }] })));
    expect(like).toHaveAttribute("aria-pressed", "true");
  });

  it("acknowledges message submission before a response and keeps a rejected draft intact", async () => {
    const response = deferred<unknown>();
    const snapshot: Community = { ...data, posts: [], messages: [], person };
    const send = vi.fn((_url: string, options: RequestInit) => {
      const op = (options.body as FormData).get("op");
      return op === "message" ? response.promise : Promise.resolve(valid(snapshot));
    });
    vi.stubGlobal("fetch", send);
    mount("chat", snapshot);
    const input = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(input, { target: { value: "Keep this draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(input).toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: "Sending…" })).toBeDisabled();
    // Even if a second submit event arrives before the network result, send only once.
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(send.mock.calls.filter(([,opts]) => (opts.body as FormData).get("op") === "message")).toHaveLength(1));
    await act(async () => response.resolve({ ok: false, status: 400 }));
    expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
    expect(input).not.toHaveAttribute("readonly");
    expect(input).toHaveValue("Keep this draft");
  });

  it("announces unread totals and preserves accessible shortcuts when the count reaches zero", async () => {
    const snapshot: Community = { ...data, unread: 2, events: [{ kind: "like", name: "Reviewer", preview: "A post", created: "2026-12-23T01:00:00Z" }] };
    const send = vi.fn().mockResolvedValue(valid({ ...snapshot, unread: 0, readThrough: "2026-12-23T02:00:00Z" }));
    vi.stubGlobal("fetch", send);
    mount("activity", snapshot);
    expect(screen.getByRole("link", { name: "Notifications, 1 unread" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Messages, 2 unread" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(screen.getByRole("button", { name: "Marking as read…" })).toBeDisabled();
    expect(await screen.findByRole("link", { name: "Notifications" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Messages" })).toBeVisible();
  });

  it.each(["home", "discover", "create", "activity", "profile", "notifications", "inbox"])("has stable accessible destinations on %s", view => {
    mount(view, { ...data, posts: [] });
    const navigation = screen.getByRole("navigation", { name: "Social navigation" });
    expect(navigation.querySelectorAll("a")).toHaveLength(5);
    for (const label of ["Home", "Discover", "Create", "Activity", "Profile"]) {
      const link = Array.from(navigation.querySelectorAll("a")).find(a => a.textContent === label);
      expect(link).toBeVisible();
      expect(link).toHaveAttribute("href");
      if (label.toLowerCase() === view) expect(link).toHaveAttribute("aria-current", "page");
    }
    expect(screen.getByRole("link", { name: "Notifications" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Messages" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#social-content");
  });
});
