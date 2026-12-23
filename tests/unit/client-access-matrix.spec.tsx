import BarberLayout from "@/app/(platform)/dashboard/barber/layout";
import ShopLayout from "@/app/(platform)/dashboard/owner/layout";
import {describe,expect,it,vi} from "vitest";
import Barber from "@/app/(platform)/dashboard/barber/page";
import Shop from "@/app/(platform)/dashboard/owner/page";
import Home from "@/app/(platform)/dashboard/client/page";

const {read,authorize,age}=vi.hoisted(()=>({read:vi.fn(),authorize:vi.fn(),age:vi.fn()}));
vi.mock("@/lib/auth/guards",()=>({getAuthorizedUser:authorize}));
vi.mock("@/lib/community/server",()=>({community:read,ageStatus:age}));
vi.mock("@/lib/config/runtime",()=>({isDemoMode:()=>false}));
vi.mock("next/navigation",()=>({redirect:(path:string)=>{throw Error(path)}}));
vi.mock("@/components/operations/barber-workspace",()=>({BarberWorkspace:()=>null}));
vi.mock("@/components/operations/owner-operations-workspace",()=>({OwnerOperationsWorkspace:()=>null}));
vi.mock("@/components/dashboard/dashboard-shell",()=>({DashboardShell:()=>null}));
vi.mock("@/components/client-experience/scoped-overview",()=>({ScopedOverview:()=>null}));
vi.mock("@/components/client-experience/client-community",()=>({ClientCommunity:()=>null}));

describe.each(["client_user","barber_user","shop_owner_user"])("direct access for %s",role=>{
 it.each([0,1,2,3])("respects independent approvals %i and revocation",async mask=>{
   authorize.mockResolvedValue({role,id:"test",name:"Test",locationIds:[]});
   age.mockResolvedValue("eligible");
   const badges={barber:Boolean(mask&1),shop:Boolean(mask&2)};
   read.mockResolvedValue({badges});
   for(const [allowed,layout] of [[badges.barber,BarberLayout],[badges.shop,ShopLayout]] as const){
     const deepLink=layout({children:"approved workspace"});
     if(allowed)await expect(deepLink).resolves.toBe("approved workspace");
     else await expect(deepLink).rejects.toThrow("/access-denied");
   }
   const home=await Home({searchParams:Promise.resolve({})});
   expect(home.props.view).toBe("home");
   expect(age).toHaveBeenCalledWith("test");
   expect(home.props.initial.badges).toEqual(badges);
   for(const [allowed,page] of [[badges.barber,Barber],[badges.shop,Shop]] as const){
     if(allowed)await expect(page()).resolves.toBeTruthy();
     else await expect(page()).rejects.toThrow("/access-denied");
   }
   for(const status of ["pending","rejected","revoked"]){
     read.mockResolvedValue({badges:{barber:false,shop:false},requests:{shop:status,barber:status}});
     await expect(Barber()).rejects.toThrow("/access-denied");
     await expect(Shop()).rejects.toThrow("/access-denied");
   }
   read.mockRejectedValue(Error("offline"));
   await expect(Barber()).rejects.toThrow("/access-denied");
   await expect(Shop()).rejects.toThrow("/access-denied");
 });
});

it("does not load social data if the age gate is unavailable",async()=>{
 authorize.mockResolvedValue({role:"client_user",id:"test",name:"Test",locationIds:[]});
 age.mockResolvedValue("unavailable");
 read.mockClear();
 const gate=await Home({searchParams:Promise.resolve({})});
 expect(gate.props.initial).toBe("unavailable");
 expect(read).not.toHaveBeenCalled();
});


it.each(["activity", "notifications", "inbox"])("forwards %s without changing the canonical read scope", async view => {
 authorize.mockResolvedValue({role:"client_user",id:"test",name:"Test",locationIds:[]});
 age.mockResolvedValue("eligible");
 read.mockResolvedValue({badges:{barber:false,shop:false},posts:[],events:[],hidden:[],requests:{}});
 read.mockClear();
 const result=await Home({searchParams:Promise.resolve({view})});
 expect(result.props.view).toBe(view);
 expect(read.mock.calls[0][5]).toEqual(expect.objectContaining({surface:"home"}));
 expect(read.mock.calls[0][9]).toBe(view);
});
