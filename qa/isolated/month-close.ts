import { bookingQuote } from "../../lib/fintech/booking-quote";

type Sale = {
  id: string; service: number; tip: number; cardBps: number;
  batch: string; // eligible payout window for this account
};
type Funding = {status:"settled"|"pending"|"refunded"; unallocatedNet: number};

// Read-only forecast for ONE account/month. Never authorize a charge based
// on future volume. Include only confirmed bookings and one proposed batch.
// Fixed costs are paid once per month/window, never once per ticket.
export function forecastMonth(sales: Sale[], funding: Funding) {
  if(!sales.length || !Number.isSafeInteger(funding.unallocatedNet) || funding.unallocatedNet<0)
    throw Error("Invalid monthly inputs");
  const seen=new Set<string>();
  const batches=new Map<string,number>();
  const rows=sales.map(s=>{
    if(!s.id || seen.has(s.id) || !s.batch || !Number.isSafeInteger(s.cardBps) || s.cardBps<0)
      throw Error("Invalid or duplicate sale");
    seen.add(s.id);
    const q=bookingQuote(s.service,s.tip,{cardBps:s.cardBps,bookings:sales.length,payouts:1});
    batches.set(s.batch,(batches.get(s.batch)??0)+q.barber);
    // Reserve rounded-up percentage payout cost per sale, even when batched.
    const variable=q.fee-q.card-Math.ceil(q.barber/400)-q.reserve-q.overhead;
    return {id:s.id,barber:q.barber,fee:q.fee,reserve:q.reserve,variable};
  });
  const fixed=200+25*batches.size;
  const available=funding.status==="settled"?funding.unallocatedNet:0;
  const covered=Math.min(fixed,available);
  const uncovered=fixed-covered;
  const allocated=Math.ceil(uncovered/rows.length);
  const holds=rows.filter(r=>r.variable-allocated<50).map(r=>r.id);
  const sum=(key:"variable"|"barber"|"reserve")=>rows.reduce((n,r)=>n+r[key],0);
  return {
    holds, fixed, covered, remainingSubscription:available-covered,
    bookingContribution:sum("variable")-uncovered,
    combinedContribution:sum("variable")-fixed+available,
    reserve:sum("reserve"),barberDue:sum("barber"),
    // No executable payout instructions. Recompute the entire cohort after any hold.
    proposedBatches:holds.length ? [] : Array.from(batches.entries())
  };
}
