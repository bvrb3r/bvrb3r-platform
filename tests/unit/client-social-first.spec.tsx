import { describe, expect, it, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ClientCommunity } from "@/components/client-experience/client-community";
import { scopeFor, socialView, type Community } from "@/lib/community/model";

const initial: Community = {
  badges: { shop: false, barber: false },
  posts: [],
  hidden: [],
  requests: {},
  events: [],
};
const page = (view: string, extra: Partial<Community> = {}, term = "") =>
  render(<ClientCommunity initial={{ ...initial, ...extra }} view={view} term={term} name="Member" />);
afterEach(() => vi.unstubAllGlobals());
describe("Social first", () => {
  it("keeps Activity under Profile and calls the base identity User Account", () => {
    page("profile");
    expect(screen.getByText("User Account")).toBeVisible();
    expect(screen.getByRole("link", {name:"Activity →"})).toHaveAttribute("href", "/dashboard/client?view=activity");
    expect(screen.getByRole("link", {name:"Creator Studio →"})).toHaveAttribute("href", "/dashboard/client?view=studio");
    expect(screen.queryByText(/client account/i)).toBeNull();
  });
  it("preserves the search or topic across pages", () => {
    expect(scopeFor("topic", null, 1, "  tampa ")).toEqual({
      surface: "topic",
      subject: null,
      page_no: 1,
      term: "tampa",
    });
    expect(scopeFor("clips").surface).toBe("clips");
  });
  it("does not overwrite the saved draft when composing a topic post", () => {
    page("create", { draft: "a private draft" }, "tampa");
    expect(screen.getByLabelText("Caption")).toHaveValue("#tampa ");
  });
  it("saves a text draft without publishing", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true, json: async () => initial });
    vi.stubGlobal("fetch", send);
    page("create", { draft: "Current text" });
    fireEvent.click(screen.getByText("Save text draft"));
    await screen.findByText(/Text draft saved/);
    expect(send.mock.calls[0][1].body.get("op")).toBe("draft");
    expect(send.mock.calls[0][1].body.get("content")).toBe("Current text");
  });
  it("keeps studio data out of a public profile", () => {
    page("member", { studio: { likes: 101 } });
    expect(screen.queryByText("101")).toBeNull();
  });
  it("handles missing clips without fake engagement", () => {
    page("clips");
    expect(screen.getByText("No clips yet")).toBeVisible();
    expect(screen.queryByLabelText("Like clip")).toBeNull();
  });
  it("preserves a draft if the server returns an error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    page("create", { draft: "Keep this" });
    fireEvent.click(screen.getByText("Save text draft"));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Could not save"));
    expect(screen.getByLabelText("Caption")).toHaveValue("Keep this");
  });
});

describe("Feed continuation", () => {
  const posts = Array.from({ length: 30 }, (_, i) => ({
    id: String(i),
    body: "content " + i,
    author: "a",
    name: "Test",
    mine: false,
    badges: initial.badges,
    created: "2026-12-21T00:00:00Z",
    story: false,
    media: null,
    following: false,
    liked: false,
    likes: 0,
    saved: false,
    replies: [],
  }));
  it("retries a failed page without duplicating overlapping posts", async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(Error("offline"))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ...initial,
          posts: [posts[29], { ...posts[0], id: "30", body: "new post" }],
        }),
      });
    vi.stubGlobal("fetch", send);
    page("home", { posts });
    fireEvent.click(screen.getByText("Load more posts"));
    fireEvent.click(await screen.findByText("Retry loading posts"));
    await screen.findByText("new post");
    expect(screen.getAllByRole("article")).toHaveLength(31);
    expect(send.mock.calls[1][1].body.get("page")).toBe("1");
    expect(screen.queryByText("Load more posts")).toBeNull();
  });
  it("clears content after access is withdrawn", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status: 403, ok: false }));
    page("home", { posts });
    fireEvent.click(screen.getByText("Load more posts"));
    await waitFor(() => expect(screen.queryAllByRole("article")).toHaveLength(0));
  });
});

it("compares publication periods and links to the creator's top post", () => {
  const report = {
    current: { likes: 4 },
    previous: { likes: 2 },
    top: [{ id: "abc", caption: "Fade", interactions: 4 }],
  };
  page("studio", { insights: { 7: report, 30: { ...report, previous: { likes: 6 }, top: [] } } });
  expect(screen.getByText("+2 vs previous")).toBeVisible();
  expect(screen.getByText("Fade · 4 interactions")).toHaveAttribute("href", "?view=post&id=abc");
  fireEvent.click(screen.getByText("30 days"));
  expect(screen.getByText("-2 vs previous")).toBeVisible();
  expect(screen.queryByText("Fade · 4 interactions")).toBeNull();
});

describe("Session and first visit", () => {
  it("removes private drafts and shortcuts when a write loses authorization", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 403 }));
    page("create", { draft: "Personal draft", badges: { barber: true, shop: true } });
    fireEvent.click(screen.getByText("Save text draft"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Access interrupted");
    expect(screen.queryByLabelText("Caption")).toBeNull();
    expect(screen.queryByLabelText("Business Dashboard")).toBeNull();
    expect(screen.queryByLabelText("Professional Dashboard")).toBeNull();
  });
  it("keeps navigation available without showing empty data as real", () => {
    render(<ClientCommunity name="Test" initial={null} view="notifications" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Community is unavailable");
    expect(screen.queryByText("No new likes or replies.")).toBeNull();
    expect(screen.getByRole("navigation")).toBeVisible();
  });
  it("offers a path from a new feed to interests", () => {
    page("home");
    expect(screen.getByText(/Choose your interests/)).toHaveAttribute("href", "?view=groups");
  });
});

describe("Social route normalization", () => {
  it.each([null, undefined, "unknown", ["settings", "home"]])(
    "falls back to Home for invalid query values %j",
    (input) => {
      expect(socialView(input)).toBe("home");
    },
  );
  it("allows settings to use the home payload without replacing the requested screen", () => {
    expect(socialView("settings")).toBe("settings");
    expect(scopeFor("settings").surface).toBe("home");
  });
});
