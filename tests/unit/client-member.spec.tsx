import { render,screen,fireEvent,waitFor } from "@testing-library/react";
import { describe,it,vi,expect,afterEach } from "vitest";
import { ClientCommunity } from "@/components/client-experience/client-community";
import { PreviewStore } from "@/components/client-experience/preview-store";
import { scopeFor } from "@/lib/community/model";

const id="a01f40ee-cd45-4def-b99c-3a556ecbb111";
const base={badges:{barber:false,shop:false},posts:[],requests:{},hidden:[],events:[],
  person:{id,name:"Jay",bio:"Cuts",city:"Tampa",badges:{barber:true,shop:true},mine:false,
  barberId:"jay",shops:[{name:"Jay Studio",city:"Tampa"}],chat:true,following:true,followsYou:true}};
afterEach(()=>vi.unstubAllGlobals());
describe("member surfaces",()=>{
 it("rejects malformed profile IDs and impossible pages",()=>{
   expect(scopeFor("chat","wrong",-2)).toEqual({surface:"chat",subject:null,page_no:0});
   expect(scopeFor("owner",null,"Infinity")).toEqual({surface:"home",subject:null,page_no:0});
   expect(scopeFor("member",id,3)).toEqual({surface:"member",subject:id,page_no:3});
 });
 it("opens a public booking or shop search from a dual professional profile",()=>{
   render(<ClientCommunity name="Me" initial={base} view="member" subject={id}/>);
   expect(screen.getByText("Book with Jay →")).toHaveAttribute("href","/booking/new?barberId=jay");
   expect(screen.getByText(/Jay Studio/)).toHaveAttribute("href","/dashboard/client/search?type=shops&q=Jay%20Studio");
   expect(screen.getByText("Message →")).toHaveAttribute("href","?view=chat&id="+id);
   expect(screen.queryByLabelText("Business Dashboard")).toBeNull();
   expect(screen.queryByLabelText("Professional Dashboard")).toBeNull();
 });
 it("keeps personal and business conversations separate",()=>{
   render(<ClientCommunity name="Me" initial={{...base,contacts:[{id,name:"Jay",unread:2}]}} view="inbox"/>);
   expect(screen.getByText(/Bookings, shops/)).toHaveAttribute("href","/dashboard/client/messages");
   expect(screen.getByText(/Jay/)).toHaveAttribute("href","?view=chat&id="+id);
 });
 it("marks the opened contact seen and sends the correct recipient",async()=>{
   const send=vi.fn().mockResolvedValue({ok:true,json:async()=>base});
   vi.stubGlobal("fetch",send);
   render(<ClientCommunity name="Me" initial={base} view="chat" subject={id}/>);
   await waitFor(()=>expect(send).toHaveBeenCalledTimes(1));
   expect(send.mock.calls[0][1].body.get("op")).toBe("seen");
   fireEvent.change(screen.getByLabelText("Message"),{target:{value:"Hello"}});
   fireEvent.click(screen.getByText("Send"));
   await waitFor(()=>expect(send).toHaveBeenCalledTimes(2));
   const body=send.mock.calls[1][1].body;
   expect([body.get("op"),body.get("target"),body.get("content")]).toEqual(["message",id,"Hello"]);
 });
 it("hides the composer when personal messaging is disabled",()=>{
   vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:true,json:async()=>({...base,person:null})}));
   render(<ClientCommunity name="Me" initial={{...base,person:null}} view="chat" subject={id}/>);
   expect(screen.queryByText("Send")).toBeNull();
 });
 it("opens older saved items without going back to the global feed",()=>{
   render(<ClientCommunity name="Me" initial={base} view="saved" page={1}/>);
   expect(screen.getByText("← Newer")).toHaveAttribute("href","?view=saved&page=0");
 });
 it("preserves the checkout key on a failed confirmation",async()=>{
   const checkout=vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({catalog:[],orders:[]});
   render(<PreviewStore initial={{catalog:[{id,name:"Comb",cents:1250,stock:2,location:"Test"}],orders:[]}} checkout={checkout}/>);
   fireEvent.change(screen.getByLabelText("Quantity for Comb"),{target:{value:"2"}});
   expect(screen.getByText(/Subtotal/)).toHaveTextContent("$25.00");
   fireEvent.click(screen.getByText("Place test order"));
   await screen.findByText(/Check prices/);
   fireEvent.click(screen.getByText("Place test order"));
   await screen.findByText(/Test order recorded/);
   expect(checkout.mock.calls[0]).toEqual(checkout.mock.calls[1]);
 });
});
