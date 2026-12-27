import {beforeEach, expect, it, vi} from "vitest";
import { GET } from "@/app/api/community/feed/route";
const mock=vi.hoisted(()=>({get:vi.fn(),query:vi.fn(),preview:vi.fn()}));
vi.mock("@/lib/auth/session",()=>({getCurrentUserFromServer:mock.get}));
vi.mock("@/lib/auth/roles",()=>({isRoleAllowed:(role:string,allowed:string[])=>allowed.includes(role)}));
vi.mock("@/lib/community/dashboard-read",()=>({isDashboardPreview:mock.preview,startDashboardTiming:()=>({})}));
vi.mock("@/lib/community/server",()=>({community:mock.query,FeedDenied:class extends Error{},FeedChanged:class extends Error{}}));

const id="dd0386a0-8afa-4313-9ef1-ce0700000001";
function read(extra:Record<string,string>={}){
  return GET(new Request("https://example.invalid/api/community/feed",{headers:{
    "sec-fetch-site":"same-origin","x-feed-viewer":"viewer","x-feed-view":"discover",
    "x-feed-prefix":id,"x-feed-term":"Tampa","x-feed-page":"0",...extra
  }}));
}
beforeEach(()=>{
  vi.resetAllMocks();
  mock.get.mockResolvedValue({mode:"supabase",authenticated:true,user:{role:"client_user",id:"viewer",accountStatus:"active"}});
  mock.preview.mockReturnValue(true);
  mock.query.mockResolvedValue({posts:[],feedMore:false,feedNext:false,hidden:["omitted"]});
});
it("keeps responses private and uses the authenticated reader",async()=>{
  const r=await read();expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toBe("private, no-store");
  expect(await r.json()).toEqual({posts:[],more:false,next:false});
  const args=mock.query.mock.calls[0];expect(args.slice(0,4)).toEqual(["viewer","read",null,""]);
  expect(args[5]).toEqual({surface:"discover",page_no:0,term:"Tampa",subject:null});
  expect(args.at(-1)).toBe(id);
});
it("rejects other deployment environments before authentication",async()=>{
  mock.preview.mockReturnValue(false);expect((await read()).status).toBe(404);expect(mock.get).not.toHaveBeenCalled();
});
it.each([["sec-fetch-site","cross-site"],["x-feed-viewer","other"],["x-feed-page","-1"],["x-feed-page","10001"],
  ["x-feed-prefix",""],["x-feed-prefix",id+","+id],["x-feed-prefix","junk"],["x-feed-view","inbox"],["x-feed-term","%"]] as const)
("rejects invalid %s %s",async (key,value)=>{
  expect([400,403]).toContain((await read({[key]:value})).status);
  expect(mock.query).not.toHaveBeenCalled();
});
it("does not replay errors",async()=>{
  mock.query.mockRejectedValue(new Error("offline"));
  expect((await read()).status).toBe(503);expect(mock.query).toHaveBeenCalledOnce();
});
