import type { bookingQuote } from "../../lib/fintech/booking-quote";

type Quote = ReturnType<typeof bookingQuote>;
type Receipt = {
  payment: string; balanceId: string; transferId: string; currency: string;
  gross: number; fee: number; net: number; transferred: number; reversed: number;
  refunded: number; disputed: boolean;
};

// One closed batch of captured freelance bookings. Bank payout and account costs
// remain estimates until connected-account statements are available.
export function reconcileBatch(expected: {payment: string; quote: Quote}[], receipts: Receipt[]) {
  const issues: string[] = [];
  const quotes = new Map<string, Quote>();
  const ids = new Set<string>();
  let projected = 0, adjusted = 0;
  if (!expected.length) issues.push("empty batch");
  for (const {payment,quote} of expected) {
    if (!payment || quotes.has(payment) || !quote.allowed) issues.push("invalid booking");
    quotes.set(payment, quote);
    projected += quote.contribution;
  }
  for (const r of receipts) {
    const q = quotes.get(r.payment);
    if (!q) { issues.push("unexpected or duplicate payment"); continue; }
    quotes.delete(r.payment);
    for (const id of [r.balanceId,r.transferId]) {
      if (!id || ids.has(id)) issues.push("missing or reused processor reference");
      ids.add(id);
    }
    if (r.currency !== "usd" || ![r.gross,r.fee,r.net,r.transferred,r.reversed,r.refunded]
      .every(x => Number.isSafeInteger(x) && x >= 0)) issues.push("invalid receipt");
    if (r.gross !== q.total || r.net !== r.gross - r.fee) issues.push("capture mismatch");
    if (r.transferred !== q.barber) issues.push("barber transfer mismatch");
    if (r.reversed || r.refunded || r.disputed !== false) issues.push("payment exception");
    const contribution = r.net - r.transferred - q.payout - q.account - q.reserve - q.overhead;
    if (contribution < 50) issues.push("below floor");
    if (r.fee !== q.card) issues.push("processor fee variance");
    adjusted += contribution;
  }
  if (quotes.size) issues.push("missing settlement");
  return { issues, projected, reconciled: issues.length ? null : adjusted };
}
