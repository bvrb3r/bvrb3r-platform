import {render,screen,within,fireEvent,waitFor} from "@testing-library/react";
import {describe,expect,it,vi,afterEach} from "vitest";
import {ClientCommunity} from "@/components/client-experience/client-community";
const data={requests:{},posts:[],events:[],hidden:[],badges:{barber:false,shop:false}};
afterEach(()=>vi.unstubAllGlobals());
describe("universal client home",()=>{
 it.each([[false,false],[true,false],[false,true],[true,true]])("barber %s shop %s",(barber,shop)=>{
   render(<ClientCommunity name="Test Member" initial={{...data,badges:{barber,shop}}} view="home"/>);
   const nav=within(screen.getByRole("navigation",{name:"Social navigation"}));
   expect(nav.getAllByRole("link").map(a=>a.textContent)).toEqual(["Home","Discover","Create","Activity","Profile"]);
   expect(screen.queryByLabelText("Professional Dashboard")?.getAttribute("href")).toBe(barber?"/dashboard/barber":undefined);
   expect(screen.queryByLabelText("Business Dashboard")?.getAttribute("href")).toBe(shop?"/dashboard/owner":undefined);
 });
 it("keeps a pending request separate from dashboard approval",async()=>{
   const post=vi.fn().mockResolvedValue({ok:true,json:async()=>({...data,requests:{barber:"pending"}})});
   vi.stubGlobal("fetch",post);
   render(<ClientCommunity name="Member" initial={data} view="access"/>);
   fireEvent.change(screen.getByLabelText("Professional name and city"),{target:{value:"Sample, Tampa"}});
   fireEvent.click(screen.getByText("Apply as Barber"));
   await waitFor(()=>expect(screen.getByText("pending")).toBeVisible());
   expect(screen.queryByLabelText("Professional Dashboard")).toBeNull();
   expect(screen.getByText("Apply as Shop Owner")).toBeEnabled();
   expect(post.mock.calls[0][1].body.get("content")).toBe("barber:Sample, Tampa");
 });
});
