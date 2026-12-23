import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LoadingSocialPage from "@/app/(platform)/dashboard/client/loading";
import { ClientCommunity } from "@/components/client-experience/client-community";
import type { Community, Entry } from "@/lib/community/model";
import { createReactionQueue } from "@/components/client-experience/reaction-queue";

const post: Entry = {
  id:"post", author:"another", name:"Zara", body:"A culture post", badges:{barber:false,shop:false},
  mine:false, story:false, created:"2026-12-22", media:null, following:false, liked:false,
  likes:3,saved:false,replies:[]
};
const snapshot=(patch:Partial<Entry>={}):Community=>({
  posts:[{...post,...patch}],badges:{barber:false,shop:false},requests:{},events:[],hidden:[]
});
function deferred<T>() {
  let resolve!: (value:T)=>void;
  const promise=new Promise<T>(r=>{resolve=r});
  return {promise,resolve};
}
function response(patch:Partial<Entry>={}) {
  return {ok:true,json:async()=>snapshot(patch)};
}
function mount(view="home"){return render(<ClientCommunity name="Jordan Carter" initial={snapshot()} view={view}/>);}
function like(){return screen.getByRole("button",{name:/Like post by Zara/});}

afterEach(()=>vi.unstubAllGlobals());
describe("Social foundation: immediate feedback and reconciliation",()=>{
  it("retains all five navigation destinations and both header shortcuts during route loading",()=>{
    render(<LoadingSocialPage/>);
    expect(screen.getByRole("navigation",{name:"Social navigation"})).toBeVisible();
    for (const label of ["Home", "Discover", "Create", "Activity", "Profile", "Notifications", "Messages"])
      expect(screen.getByRole("link",{name:label})).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(screen.queryByRole("link",{current:"page"})).toBeNull();
  });
  it("reflects intent before a network promise settles and restores truth on failure",async()=>{
    const request=deferred<unknown>();
    vi.stubGlobal("fetch",vi.fn(()=>request.promise));
    mount();
    fireEvent.click(like());
    expect(like()).toHaveAttribute("aria-pressed","true");
    expect(like()).toHaveAccessibleName("Like post by Zara, 4 likes");
    await act(async()=>request.resolve({ok:false,status:400}));
    expect(like()).toHaveAttribute("aria-pressed","false");
    expect(like()).toHaveAccessibleName("Like post by Zara, 3 likes");
    expect(screen.getByText(/Could not save/)).toBeVisible();
  });
  it("retains the latest intent across a stale response and coalesces waiting taps",async()=>{
    const writes=[deferred<unknown>(),deferred<unknown>()];
    const send=vi.fn().mockImplementationOnce(()=>writes[0].promise).mockImplementationOnce(()=>writes[1].promise);
    vi.stubGlobal("fetch",send);
    mount();
    fireEvent.click(like());
    await waitFor(()=>expect(send).toHaveBeenCalledTimes(1));
    fireEvent.click(like());fireEvent.click(like());fireEvent.click(like());
    expect(like()).toHaveAttribute("aria-pressed","false");
    expect(like()).toHaveAccessibleName("Like post by Zara, 3 likes");
    await act(async()=>writes[0].resolve(response({liked:true,likes:4})));
    await waitFor(()=>expect(send).toHaveBeenCalledTimes(2));
    expect(like()).toHaveAccessibleName("Like post by Zara, 3 likes");
    await act(async()=>writes[1].resolve(response({liked:false,likes:3})));
    expect(send.mock.calls.map(call=>call[1].body.get("op"))).toEqual(["like","unlike"]);
    expect(like()).toHaveAttribute("aria-pressed","false");
  });
  it("shows immediate comment progress, suppresses duplicate submission and preserves text after failure",async()=>{
    const req=deferred<unknown>();
    const send=vi.fn(()=>req.promise);
    vi.stubGlobal("fetch",send);
    mount();
    fireEvent.click(screen.getByRole("button",{name:"Comment on post by Zara"}));
    const input=screen.getByRole("textbox",{name:/Comment on Zara/});
    expect(input).toHaveFocus();
    fireEvent.change(input,{target:{value:"Keep this text"}});
    fireEvent.click(screen.getByRole("button",{name:"Post"}));
    expect(screen.getByRole("button",{name:"Posting…"})).toBeDisabled();
    fireEvent.submit(input.closest("form")!);
    await waitFor(()=>expect(send).toHaveBeenCalledTimes(1));
    await act(async()=>req.resolve({ok:false,status:400}));
    expect(input).toHaveValue("Keep this text");
    expect(screen.getByRole("button",{name:"Post"})).toBeEnabled();
  });
  it("does not replay or dispatch more queued mutations when the response is lost",async()=>{
    const send=vi.fn().mockRejectedValue(new TypeError("Connection lost"));
    vi.stubGlobal("fetch",send);
    mount();
    fireEvent.click(like());
    await screen.findByRole("button", {name:"Refresh to verify"});
    expect(like()).toHaveAttribute("aria-pressed","false");
    fireEvent.click(screen.getByRole("button",{name:/Save post by Zara/}));
    expect(send).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Could not confirm the previous change/)).toBeVisible();
  });
  it("opens the quote composer without a network request",()=>{
    const send=vi.fn();vi.stubGlobal("fetch",send);mount();
    fireEvent.click(screen.getByText("Quote"));
    expect(screen.getByRole("textbox",{name:"Post text"})).toBeVisible();
    expect(send).not.toHaveBeenCalled();
  });
  it("shows a real account-initial avatar when no portrait is provided",()=>{
    mount("profile");
    expect(screen.getByRole("img",{name:"Jordan Carter profile placeholder"})).toHaveTextContent("JC");
  });
  it("uses a welcoming composer and an accessible search control",()=>{
    const {unmount}=mount("create");
    expect(screen.getByLabelText("Caption")).toHaveAttribute("placeholder","Share something with the culture…");
    expect(screen.getByLabelText("Add photos or video")).toBeVisible();
    unmount();mount("discover");
    expect(screen.getByRole("button",{name:"Search"})).toBeVisible();
    expect(screen.getByRole("searchbox",{name:"Search posts and people"})).toBeVisible();
  });
  it("coalesces a burst of 200 reaction intents to the final desired write",async()=>{
    const q=createReactionQueue(), executed:number[]=[];
    const results=await Promise.all(Array.from({length:200},(_,i)=>q.enqueueLatest("like:post",async()=>{
      executed.push(i);
      return true;
    })));
    expect(results.every(Boolean)).toBe(true);
    expect(executed).toEqual([199]);
    expect(q.hasPending()).toBe(false);
  });
});
