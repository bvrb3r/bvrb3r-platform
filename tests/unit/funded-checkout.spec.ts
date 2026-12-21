import {it,expect} from "vitest";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {SandboxLedger} from "../../qa/isolated/funded-checkout";

it("persists allocations across restarts and batches completed transfers once",()=>{
  const dir=mkdtempSync(join(tmpdir(),"qa-ledger-"));
  const path=join(dir,"qa.db");
  const a=new SandboxLedger(path), b=new SandboxLedger(path);
  try{
    const args=["r","barber","2026-12",225] as const;
    a.fund(...args,"pending");
    const sale=["one","barber","2026-12","w1",3500,700,290] as const;
    expect(()=>a.checkout(...sale)).toThrow();
    a.fund(...args,"settled");
    const q=a.checkout(...sale);
    expect(q).toMatchObject({covered:225,barber:4200,contribution:107});
    expect(b.checkout(...sale)).toEqual(q);
    expect(()=>b.checkout("one","barber","2026-12","w1",3500,701,290)).toThrow();
    const second=b.checkout("two","barber","2026-12","w1",5500,700,290);
    expect(second.covered).toBe(0);
    expect(a.checkout("three","barber","2026-12","w2",3500,700,290).fixedOutstanding).toBe(25);
    expect(a.report("barber","2026-12")?.spent).toBe(225);
    a.verify("one",q.total,q.card,true);
    const batch=["barber","2026-12","w1"] as const;
    expect(()=>b.batch(...batch)).toThrow();
    b.verify("two",second.total,second.card,true);
    expect(a.batch(...batch)).toEqual({created:true,cents:10400});
    expect(b.batch(...batch)).toEqual({created:false,cents:10400});
    expect(()=>a.checkout("late","barber","2026-12","w1",3500,0,290)).toThrow();
    a.verify("two",second.total,second.card,true,true);
    b.verify("two",second.total,second.card,true);
    expect(()=>a.batch(...batch)).toThrow();
    expect(b.report("barber","2026-12")?.alerts).toBe(1);
    a.fund(...args,"refunded");
    a.fund(...args,"settled");
    expect(()=>b.checkout(...sale)).toThrow();
  } finally {a.close();b.close();rmSync(dir,{recursive:true});}
});

it("rejects unsupported cost, account, tip and refund risk without allocating funds",()=>{
  const a=new SandboxLedger();
  a.fund("r","b","2026-12",2300,"settled");
  for(const [tip,bps] of [[3500,290],[700,540],[0,0]])
    expect(()=>a.checkout("bad","b","2026-12","w",3500,tip,bps)).toThrow();
  expect(()=>a.checkout("bad","other","2026-12","w",3500,0,290)).toThrow();
  const q=a.checkout("good","b","2026-12","w",3500,0,290);
  expect(q.covered).toBe(225);
  a.verify("good",q.total,q.card+1,true);
  expect(()=>a.batch("b","2026-12","w")).toThrow();
  a.close();
});
