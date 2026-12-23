import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HomeSuggestions } from "@/components/client-experience/home-suggestions";

vi.mock("@/components/client-experience/portrait", () => ({ Portrait: () => null }));

describe("first visit creator suggestions", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses Discover, limits the list, and removes a successful follow", async () => {
    const suggested = ["one", "two", "three"].map(name => ({id:name, name, matches:false}));
    const request = vi.fn().mockResolvedValue({ok:true,status:200,json:async()=>({suggested})});
    vi.stubGlobal("fetch", request);
    const act = vi.fn().mockResolvedValue(true);
    render(<HomeSuggestions busy={false} act={act} onDenied={vi.fn()} />);
    const follow = await screen.findByRole("button", {name:"Follow @one"});
    expect(request.mock.calls[0][1].body.get("view")).toBe("discover");
    expect(screen.queryByRole("button", {name:"Follow @three"})).toBeNull();
    fireEvent.click(follow);
    await waitFor(()=>expect(screen.queryByRole("button", {name:"Follow @one"})).toBeNull());
    expect(act).toHaveBeenCalledWith("follow","one");
  });

  it("keeps creator links separate from the hide action",async()=>{
    const person={id:"fixture",name:"long_creator_handle_qa",matches:true};
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:true,status:200,json:async()=>({suggested:[person]})}));
    const act=vi.fn().mockResolvedValue(true);
    render(<HomeSuggestions busy={false} act={act} onDenied={vi.fn()}/>);
    const profile=await screen.findByRole("link",{name:/long_creator_handle_qa/});
    expect(profile.getAttribute("href")).toBe("?view=member&id=fixture");
    fireEvent.click(screen.getByRole("button",{name:"Hide suggestion @long_creator_handle_qa"}));
    await waitFor(()=>expect(screen.queryByRole("button",{name:"Follow @long_creator_handle_qa"})).toBeNull());
    expect(act).toHaveBeenCalledWith("hide_person","fixture");
  });

  it("clears the private view if access expires", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ok:false,status:401}));
    const denied = vi.fn();
    render(<HomeSuggestions busy={false} act={vi.fn()} onDenied={denied} />);
    await waitFor(()=>expect(denied).toHaveBeenCalled());
  });
});
