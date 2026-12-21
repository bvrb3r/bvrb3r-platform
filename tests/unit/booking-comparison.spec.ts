import { expect, it } from "vitest";
import { bookingQuote, compareBookingFees } from "../../lib/fintech/booking-quote";
import { reconcileBatch } from "../../qa/isolated/reconcile";

it("compares identical cohorts without changing approved prices", () => {
  for (const cohort of ["common","stress"]) {
    const counts = [0,1].map(()=>({total:0,blocked:0,negative:0,target:0}));
    function check(service:number,tip:number,bookings:number,payouts:number,cardBps:number) {
      compareBookingFees(service,tip,{bookings,payouts,cardBps}).forEach((q,index)=>{
        const c=counts[index];
        if(q.fee!==(index?159:155)+Math.round(service*(index?9:8)/200) || q.barber!==service+tip ||
          q.total!==q.barber+q.fee || q.allowed!==(q.contribution>=50)) throw Error("bad allocation");
        c.total++;
        if(!q.allowed)c.blocked++;
        if(q.contribution<0)c.negative++;
        if(q.meetsTarget)c.target++;
      });
    }
    if(cohort==="common"){
      for(let s=15;s<=100;s++)for(let t=0;t<=20;t++)check(s*100,s*t,100,4,290);
    }else{
      for(const [n,p] of [[100,4],[10,4],[1,1],[100,100]])for(const rate of [290,440,540])
        for(let s=500;s<25500;s+=25)for(const tip of [0,5,10,15,18,20,25,30,50,100])
          check(s,Math.round(s*tip/100),n,p,rate);
    }
    console.info(cohort,counts);
    expect(counts[0].total).toBe(cohort==="common"?1806:120000);
    expect(counts[1].target).toBeGreaterThan(counts[0].target);
    expect(counts[1].blocked).toBeLessThanOrEqual(counts[0].blocked);
  }
});

it("withholds certification on missing, duplicated or mismatched settlements",()=>{
  const quote=bookingQuote(3500,700);
  const expected=[{payment:"p",quote}];
  const receipt={payment:"p",balanceId:"b",transferId:"t",gross:quote.total,fee:quote.card,net:quote.total-quote.card,
    currency:"usd",transferred:4200,reversed:0,refunded:0,disputed:false};
  expect(reconcileBatch(expected,[receipt]).reconciled).toBe(104);
  for(const rows of [[],[receipt,receipt],...[{payment:"wrong"},{currency:"eur"},{transferred:4199},
    {net:0},{reversed:1},{refunded:1},{disputed:true},{fee:quote.card+50,net:receipt.net-50},
    {balanceId:""}].map(change=>[{...receipt,...change}])]){
    expect(reconcileBatch(expected,rows).reconciled).toBeNull();
  }
});
