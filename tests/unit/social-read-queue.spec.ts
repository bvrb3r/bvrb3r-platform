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

describe("staging dashboard queue", () => {
  function gate() {
    let open!: () => void;
    const wait = new Promise<void>(resolve => { open = resolve; });
    return { wait, open };
  }

  it("lets another viewer pass a slow read without replaying it", async () => {
    vi.useFakeTimers();
    try {
      const queue = createReadQueue(1, 32, 4000, 110);
      const first = gate();
      const started: string[] = [];
      const pending = queue(async () => { started.push("first"); await first.wait; return "one"; });
      const other = queue(async () => { started.push("other"); return "two"; });
      await vi.advanceTimersByTimeAsync(109);
      expect(started).toEqual(["first"]);
      await vi.advanceTimersByTimeAsync(1);
      await expect(other).resolves.toBe("two");
      first.open();
      await expect(pending).resolves.toBe("one");
      expect(started).toEqual(["first","other"]);
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  it("caps two long calls at two, preserves arrival order and releases on errors", async () => {
    vi.useFakeTimers();
    try {
      const queue = createReadQueue(1, 3, 4000, 110);
      const a = gate(), b = gate();
      const started: number[] = [];
      const first = queue(async () => { started.push(1); await a.wait; throw new Error("read failure"); });
      const checked = expect(first).rejects.toThrow("read failure");
      const second = queue(async () => { started.push(2); await b.wait; return 2; });
      const third = queue(async () => { started.push(3); return 3; });
      const fourth = queue(async () => { started.push(4); return 4; });
      await vi.advanceTimersByTimeAsync(600);
      expect(started).toEqual([1,2]);
      a.open();
      await checked;
      await expect(Promise.all([third,fourth])).resolves.toEqual([3,4]);
      expect(started).toEqual([1,2,3,4]);
      b.open();
      await expect(second).resolves.toBe(2);
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  it("withdraws the extra slot immediately when the slow call finishes", async () => {
    vi.useFakeTimers();
    try {
      const queue = createReadQueue(1, 32, 4000, 110);
      const a = gate(), b = gate();
      const first = queue(() => a.wait);
      const second = queue(() => b.wait);
      const work = vi.fn(async () => "third");
      const third = queue(work);
      await vi.advanceTimersByTimeAsync(120);
      a.open();
      await first;
      await vi.advanceTimersByTimeAsync(80);
      expect(work).not.toHaveBeenCalled();
      b.open();
      await second;
      await expect(third).resolves.toBe("third");
      expect(work).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  it("never revives a timed-out waiter or overfills a queue", async () => {
    vi.useFakeTimers();
    try {
      const queue = createReadQueue(1, 1, 50, 110);
      const a = gate();
      const first = queue(() => a.wait);
      const queued = vi.fn(async () => "expired");
      const expired = expect(queue(queued)).rejects.toThrow("expired");
      await expect(queue(queued)).rejects.toThrow("busy");
      await vi.advanceTimersByTimeAsync(220);
      await expired;
      expect(queued).not.toHaveBeenCalled();
      await expect(queue(async () => "new")).resolves.toBe("new");
      a.open();
      await first;
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});

it("opens only one extra slot for a backlog of fast reads in arrival order", async () => {
  vi.useFakeTimers();
  try {
    const queue = createReadQueue(1, 32, 4000, 110);
    const times: number[] = [], order: number[] = [];
    const start = Date.now();
    let active = 0, peak = 0;
    const all = Array.from({length:7}, (_, id) => queue(async () => {
      times.push(Date.now()-start);
      order.push(id);
      peak = Math.max(++active,peak);
      await new Promise(resolve => setTimeout(resolve,60));
      active--;
      return id;
    }));
    await vi.advanceTimersByTimeAsync(600);
    expect(await Promise.all(all)).toEqual([0,1,2,3,4,5,6]);
    expect(order).toEqual([0,1,2,3,4,5,6]);
    expect(times.slice(0,3)).toEqual([0,60,110]);
    expect(times.at(-1)).toBeLessThan(300);
    expect(peak).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});
