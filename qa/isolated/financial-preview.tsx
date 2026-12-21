import React from "react";
import type { SandboxLedger } from "./funded-checkout";

const money=(cents:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);

// No customer or processor data is accepted by the client preview.
export function CheckoutPreview({quote,confirm}:{quote:Pick<ReturnType<SandboxLedger["checkout"]>,"service"|"tip"|"fee"|"total"> | null;confirm:()=>void}){
  const [sent,setSent]=React.useState(false);
  if(!quote)return <div role="alert">Booking unavailable. No payment taken.</div>;
  return <section aria-label="Sandbox checkout">
    <h2>Review booking</h2>
    <dl><dt>Service</dt><dd>{money(quote.service)}</dd>
      <dt>Tip to barber</dt><dd>{money(quote.tip)}</dd>
      <dt>Booking fee (4.5% of service + $1.59)</dt><dd>{money(quote.fee)}</dd>
      <dt>Total</dt><dd>{money(quote.total)}</dd></dl>
    <button disabled={sent} onClick={()=>{setSent(true);confirm();}}>Simulate payment of {money(quote.total)}</button>
  </section>;
}

export function FinancePreview({summary}:{summary:ReturnType<SandboxLedger["report"]>}){
  if(!summary)return <p>No sandbox bookings</p>;
  const issues=Number(summary.alerts);
  return <section aria-label="Sandbox financial review">
    <h2>Monthly forecast</h2>
    {issues>0 && <p role="alert">Review required for {issues} booking(s). Forecast withheld.</p>}
    <dl><dt>Barber earnings before adjustments</dt><dd>{money(Number(summary.barber))}</dd>
      <dt>Subscription funds allocated</dt><dd>{money(Number(summary.spent))}</dd>
      {!issues && <><dt>Projected booking contribution</dt><dd>{money(Number(summary.contribution))}</dd>
        <dt>Combined forecast including remaining subscription</dt>
        <dd>{money(Number(summary.contribution)+Number(summary.net)-Number(summary.spent))}</dd></>}
    </dl>
  </section>;
}
