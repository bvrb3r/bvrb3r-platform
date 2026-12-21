import {expect,it} from "vitest";
import {forecastMonth} from "../../qa/isolated/month-close";

const sale={id:"one",service:3500,tip:700,cardBps:290,batch:"week1"};
const paid={status:"settled",unallocatedNet:2300} as const;

it("uses settled subscription funds only once and protects the barber",()=>{
  for(const status of ["pending","refunded"] as const){
    expect(forecastMonth([sale],{...paid,status})).toMatchObject({holds:["one"],covered:0,proposedBatches:[]});
  }
  expect(forecastMonth([sale],paid)).toMatchObject({covered:225,remainingSubscription:2075,
    barberDue:4200,bookingContribution:107,combinedContribution:2182,proposedBatches:[["week1",4200]]});
  expect(forecastMonth([sale],{...paid,unallocatedNet:100}).holds).toEqual(["one"]);
  expect(()=>forecastMonth([sale,sale],paid)).toThrow();
});

it("batches per window without reducing earnings or hiding a loss",()=>{
  const sales=Array.from({length:100},(_,i)=>({...sale,id:String(i),batch:String(i%4)}));
  const batch=forecastMonth(sales,paid);
  const separate=forecastMonth(sales.map(s=>({...s,batch:s.id})),paid);
  expect(batch.combinedContribution-separate.combinedContribution).toBe(2400);
  expect(batch.barberDue).toBe(420000);
  expect(batch.proposedBatches).toHaveLength(4);
  for(const variant of [{tip:3500},{cardBps:540}]){
    const result=forecastMonth([...sales,{...sale,...variant}],paid);
    expect(result.holds).toEqual(["one"]);
    expect(result.proposedBatches).toEqual([]);
  }
});

it("checks 178521 low-volume cases with settled costs and 120000 risk scenarios",()=>{
  for(let s=1500;s<=10000;s++)for(let t=0;t<=20;t++){
    const tip=Math.round(s*t/100);
    const result=forecastMonth([{...sale,service:s,tip}],paid);
    if(result.holds.length || result.barberDue!==s+tip || result.bookingContribution<100)
      throw Error("low volume coverage failure");
  }
  let held=0;
  for(const cardBps of [290,440,540])for(let s=500;s<25500;s+=25)
    for(const t of [0,5,10,15,18,20,25,30,50,100])for(const net of [0,100,225,2300]){
      const tip=Math.round(s*t/100);
      const result=forecastMonth([{...sale,service:s,tip,cardBps}],{...paid,unallocatedNet:net});
      if(result.barberDue!==s+tip || result.combinedContribution!==result.bookingContribution+result.remainingSubscription ||
        Boolean(result.holds.length)!==(result.bookingContribution<50)) throw Error("bad allocation");
      held+=result.holds.length;
    }
  console.info("Month forecast holds",held);
  expect(held).toBeGreaterThan(0);
});
