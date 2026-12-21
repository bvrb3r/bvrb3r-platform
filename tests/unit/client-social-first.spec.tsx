import {describe,expect,it,afterEach,vi} from "vitest";
import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import {ClientCommunity} from "@/components/client-experience/client-community";
import {scopeFor,type Community} from "@/lib/community/model";

const initial:Community={badges:{shop:false,barber:false},posts:[],hidden:[],requests:{},events:[]};
const page=(view:string,extra:Partial<Community>={},term="")=>render(
  <ClientCommunity initial={{...initial,...extra}} view={view} term={term} name="Member"/>
);
afterEach(()=>vi.unstubAllGlobals());
describe("Social first",()=>{
  it("keeps Activity under Profile and calls the base identity User Account",()=>{
    page("profile");
    expect(screen.getByText("User Account")).toBeVisible();
    expect(screen.getByText("Activity →")).toHaveAttribute("href","?view=activity");
    expect(screen.getByText("Creator Studio →")).toHaveAttribute("href","?view=studio");
    expect(screen.queryByText(/client account/i)).toBeNull();
  });
  it("preserves the search or topic across pages",()=>{
    expect(scopeFor("topic",null,1,"  tampa ")).toEqual({surface:"topic",subject:null,page_no:1,term:"tampa"});
    expect(scopeFor("clips").surface).toBe("clips");
  });
  it("does not overwrite the saved draft when composing a topic post",()=>{
    page("create",{draft:"a private draft"},"tampa");
    expect(screen.getByLabelText("Caption")).toHaveValue("#tampa ");
  });
  it("saves a text draft without publishing",async()=>{
    const send=vi.fn().mockResolvedValue({ok:true,json:async()=>initial});
    vi.stubGlobal("fetch",send);
    page("create",{draft:"Current text"});
    fireEvent.click(screen.getByText("Save text draft"));
    await screen.findByText(/Text draft saved/);
    expect(send.mock.calls[0][1].body.get("op")).toBe("draft");
    expect(send.mock.calls[0][1].body.get("content")).toBe("Current text");
  });
  it("keeps studio data out of a public profile",()=>{
    page("member",{studio:{likes:101}});
    expect(screen.queryByText("101")).toBeNull();
  });
  it("handles missing clips without fake engagement",()=>{
    page("clips");
    expect(screen.getByText("No clips yet")).toBeVisible();
    expect(screen.queryByLabelText("Like clip")).toBeNull();
  });
  it("preserves a draft if the server returns an error",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:false}));
    page("create",{draft:"Keep this"});
    fireEvent.click(screen.getByText("Save text draft"));
    await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Could not save"));
    expect(screen.getByLabelText("Caption")).toHaveValue("Keep this");
  });
});
