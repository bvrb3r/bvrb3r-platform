import {describe,expect,it,vi} from "vitest";
import {createReadQueue,runFeedRead,runWindowRead} from "@/lib/community/read-queue.mjs";

describe("bounded social reads",()=>{
  it("keeps requests separate, ordered, and within the server limit",async()=>{
    const queue = createReadQueue(4);
    let active=0, peak=0;
    const started:number[]=[];
    const ids=Array.from({length:32},(_,i)=>i);
    const results=await Promise.all(ids.map(id=>queue(async()=>{
      started.push(id);
      peak=Math.max(peak,++active);
      await Promise.resolve();
      active--;
      return id;
    })));
    expect(peak).toBe(4);
    expect(started).toEqual(ids);
    expect(results).toEqual(ids);
  });
  it("releases the next read after an error",async()=>{
    const queue=createReadQueue(1);
    const first=queue(async()=>{throw new Error("offline");});
    const second=queue(async()=>"second");
    await expect(first).rejects.toThrow("offline");
    await expect(second).resolves.toBe("second");
  });
  it("never starts expired or excess work",async()=>{
    const queue=createReadQueue(1,1,20);
    let finish!:()=>void;
    const running=queue(()=>new Promise<void>(resolve=>{finish=resolve;}));
    const work=vi.fn(async()=>1);
    const waiting=queue(work);
    await expect(queue(work)).rejects.toThrow("busy");
    await expect(waiting).rejects.toThrow("expired");
    finish();
    await running;
    expect(work).not.toHaveBeenCalled();
    await expect(queue(work)).resolves.toBe(1);
  });
});

it("keeps foreground slots available during pagination without raising the shared cap",async()=>{
  const started:string[]=[];
  let release!:()=>void;
  const latch=new Promise<void>(resolve=>{release=resolve;});
  const work=async(name:string)=>{started.push(name);await latch;return name;};
  const page=Array.from({length:4},()=>runWindowRead(()=>work("page")));
  await new Promise(r=>setTimeout(r,0));
  const main=Array.from({length:3},()=>runFeedRead(()=>work("main")));
  await new Promise(r=>setTimeout(r,0));
  const first=started.slice();
  release();
  await Promise.all([...page,...main]);
  expect(first).toEqual(["page","page","main","main"]);
  expect(started).toHaveLength(7);
});
