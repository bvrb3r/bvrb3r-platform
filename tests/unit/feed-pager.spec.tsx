import { act, fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientCommunity } from "@/components/client-experience/client-community";
import { FeedPager } from "@/components/client-experience/feed-pager";
import type { Community, Entry } from "@/lib/community/model";

vi.mock("@/components/client-experience/social-signals", () => ({ resetDashboardSignals: () => {}, subscribeToSignals: () => () => {} }));
vi.mock("@/components/client-experience/upload-draft", () => ({readDraft: async () => undefined}));
const badges = {barber:false,shop:false};
function entries(start: number, size: number): Entry[] {
  return Array.from({length:size},(_,i)=>({
    id:"p"+(i+start),body:"Post number "+(i+start),author:"other",name:"Tester",
    created:"2026-12-25T12:00:00Z",mine:false,story:false,badges,media:null,
    following:true,liked:false,likes:0,saved:false,replies:[],
  }));
}
function response(start:number, n:number, more:boolean) {
  return Response.json({posts:entries(start,n),more,next:false});
}
const props={viewer:"qa",view:"home",page:0,term:"",busy:false,prefix:"p1,p2,p3"};
function setup(){
  const accept=vi.fn(),denied=vi.fn(),load=vi.fn();
  vi.stubGlobal("fetch",load);
  const wrapper=render(<FeedPager {...props} accept={accept} denied={denied}/>);
  return {accept,denied,load,wrapper,button:screen.getByRole("button",{name:"Load more posts"})};
}
afterEach(()=>{ cleanup();vi.restoreAllMocks();vi.unstubAllGlobals(); });

describe("progressive feeds",()=>{
  it.each(["home","discover"])("loads three, then six, then two on %s",async view=>{
    const initial:Community={posts:entries(1,3),badges,requests:{},hidden:[],events:[],feedMore:true,feedNext:false};
    const load=vi.fn().mockResolvedValueOnce(response(4,6,true)).mockResolvedValueOnce(response(10,2,false));
    vi.stubGlobal("fetch",load);
    render(<ClientCommunity name="QA viewer" viewerId="qa" initial={initial} view={view}/>);
    expect(screen.queryByText("Post number 4")).toBeNull();
    expect(load).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Load more posts"}));
    await screen.findByText("Post number 9");
    expect(load.mock.calls[0][1].headers["X-Feed-Prefix"]).toBe("p1,p2,p3");
    expect(load.mock.calls[0][1].headers["X-Feed-View"]).toBe(view);
    fireEvent.click(screen.getByRole("button",{name:"Load more posts"}));
    await screen.findByText("Post number 11");
    expect(load.mock.calls[1][1].headers["X-Feed-Prefix"]).toBe("p1,p2,p3,p4,p5,p6,p7,p8,p9");
    expect(screen.queryByText("Load more posts")).toBeNull();
    expect(screen.getAllByText(/^Post number /)).toHaveLength(11);
  });
  it("requires downward movement and coalesces a scroll burst",async()=>{
    let top=2000;
    vi.spyOn(HTMLElement.prototype,"getBoundingClientRect").mockImplementation(()=>({top}) as DOMRect);
    const {accept,load}=setup();
    load.mockResolvedValue(response(4,6,true));
    top=300;
    for(let i=0;i<15;i++)fireEvent.scroll(window);
    await waitFor(()=>expect(accept).toHaveBeenCalledTimes(1));
    expect(load).toHaveBeenCalledTimes(1);
  });
  it("aborts stale work on a viewer change",async()=>{
    const {accept,denied,load,wrapper,button}=setup();
    let finish!: (r:Response)=>void;
    load.mockImplementation(()=>new Promise<Response>(r=>{finish=r}));
    fireEvent.click(button);
    fireEvent.click(button);
    expect(load).toHaveBeenCalledTimes(1);
    wrapper.rerender(<FeedPager {...props} key="changed" viewer="different" accept={accept} denied={denied}/>);
    expect(load.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async()=>finish(response(4,1,false)));
    expect(accept).not.toHaveBeenCalled();
  });
  it.each([401,403])("clears private content on %i",async status=>{
    const {accept,denied,load,button}=setup();
    load.mockResolvedValue(new Response(null,{status})); fireEvent.click(button);
    await waitFor(()=>expect(denied).toHaveBeenCalledOnce());
    expect(accept).not.toHaveBeenCalled();
  });
  it("requests a fresh page for a changed prefix without replay",async()=>{
    const {accept,load,button}=setup();
    load.mockResolvedValue(new Response(null,{status:409}));fireEvent.click(button);
    await screen.findByText("Refresh feed");
    expect(load).toHaveBeenCalledOnce();
    expect(accept).not.toHaveBeenCalled();
  });
  it.each(["duplicate","empty","oversized","server error"])("rejects %s and requires explicit retry",async kind=>{
    const {accept,load,button}=setup();
    const bad=kind==="duplicate"?response(2,2,true):kind==="empty"?response(4,0,true):
      kind==="oversized"?response(4,7,true):new Response(null,{status:503});
    load.mockResolvedValueOnce(bad).mockResolvedValueOnce(response(4,6,true));
    fireEvent.click(button);
    const retry=await screen.findByText("Retry loading posts");
    expect(accept).not.toHaveBeenCalled();
    fireEvent.click(retry);
    await waitFor(()=>expect(accept).toHaveBeenCalledOnce());
  });
});
