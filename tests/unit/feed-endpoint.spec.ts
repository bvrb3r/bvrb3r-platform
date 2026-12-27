import { currentPhoto, pictureTag, splitDashboardPhotos } from "@/lib/community/photo-hints";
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

const path=id+"/"+id+".webp";
const signed="https://xtgothygxfdiifolfxwa.supabase.co/storage/v1/object/sign/client-community/"+path+"?token=fixture";
const tag=pictureTag("viewer",path)!;
function recover(hint=tag, dest="image"){
  return GET(new Request("https://example.invalid/api/community/feed?homePhoto="+hint,{headers:{
    "sec-fetch-site":"same-origin","sec-fetch-dest":dest
  }}));
}
it("does not use hints for absent paths, videos, other viewers or overlong lists",()=>{
  expect(splitDashboardPhotos("viewer",[path],tag).links.size).toBe(1);
  expect(splitDashboardPhotos("other",[path],tag).links.size).toBe(0);
  expect(splitDashboardPhotos("viewer",[],tag).links.size).toBe(0);
  expect(splitDashboardPhotos("viewer",[path],tag.repeat(8)).remaining).toEqual([path]);
  expect(pictureTag("viewer",path.replace("webp","mp4"))).toBeNull();
  expect(currentPhoto("viewer",tag,[signed.replace("supabase.co","example.org")])).toBeNull();
  expect(currentPhoto("viewer",tag,[signed.split("?")[0]])).toBeNull();
});
it("rechecks the current Home read for expired in-memory bytes",async()=>{
  mock.query.mockResolvedValue({posts:[{avatar:signed}]});
  const res=await recover();
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toBe(signed);
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  expect(mock.query.mock.calls[0][0]).toBe("viewer");
  expect(mock.query.mock.calls[0][5].surface).toBe("home");
});
it("rejects malformed hints, other viewers and newly unavailable photos",async()=>{
  expect((await recover("malformed")).status).toBe(400);
  expect((await recover(tag,"document")).status).toBe(400);
  expect(mock.query).not.toHaveBeenCalled();
  expect((await recover()).status).toBe(404);
  mock.query.mockResolvedValue({posts:[{media:signed}]});
  expect((await recover(pictureTag("other",path)!)).status).toBe(404);
  mock.get.mockResolvedValue({mode:"supabase",authenticated:false});
  expect((await recover()).status).toBe(403);
});

it.each(["profile","discover"] as const)("restricts a stale image to its %s source",async source=>{
  const url=splitDashboardPhotos("viewer",[path],tag,source).links.get(path)!;
  expect(url).toContain("&from="+source);
  mock.query.mockResolvedValue({posts:[],person:{avatar:signed},suggested:[{avatar:signed}]});
  expect((await recover(tag+"&from="+source)).status).toBe(302);
  expect(mock.query.mock.calls[0][5].surface).toBe(source);
  expect(mock.query.mock.calls[0][11]).toBe(source==="profile"?undefined:"");
  expect((await recover(tag)).status).toBe(404);
});
it("never accepts arbitrary photo scopes",async()=>{
  expect((await recover(tag+"&from=chat")).status).toBe(400);
  expect(mock.query).not.toHaveBeenCalled();
});
