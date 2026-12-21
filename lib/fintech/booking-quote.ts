// USD cents. No processor calls. One recipient, standard batched US payouts.
function model(rate: 400 | 450, service: number, tip: number, {
  cardBps = 290, bookings = 100, payouts = 4, actualCardCost = undefined
}: {cardBps?: number; bookings?: number; payouts?: number; actualCardCost?: number} = {}) {
  const valid = (x: number) => Number.isSafeInteger(x) && x >= 0 && x <= 99_999_999;
  if (![service, tip, cardBps, bookings, payouts].every(valid) || !service || !bookings ||
    !payouts || cardBps > 10000 || (actualCardCost !== undefined && !valid(actualCardCost))) {
    throw new Error("Invalid pricing inputs");
  }
  const fee = Math.floor((service * rate + 5000) / 10000) + (rate === 450 ? 159 : 155);
  const barber = service + tip;
  const total = barber + fee;
  if (!valid(total)) throw new Error("Checkout exceeds supported range");
  const card = actualCardCost ?? Math.round(total * cardBps / 10000) + 30;
  const payout = Math.ceil(barber / 400) + Math.ceil(25 * payouts / bookings);
  const account = Math.ceil(200 / bookings);
  const reserve = Math.ceil(total / 200);
  const overhead = 15;
  const contribution = fee - card - payout - account - reserve - overhead;
  return Object.freeze({ service, tip, barber, total, fee, card, payout, account, reserve,
    overhead, contribution, allowed: contribution >= 50, meetsTarget: contribution >= 100 });
}

type Costs = Parameters<typeof model>[3];

export function bookingQuote(service: number, tip: number, costs?: Costs) {
  return model(450, service, tip, costs);
}

// Comparison only. Checkout has no rate switch.
export function compareBookingFees(service: number, tip: number, costs?: Costs) {
  return [model(400, service, tip, costs), bookingQuote(service, tip, costs)] as const;
}

export function authorizeSandboxBooking(...args: Parameters<typeof bookingQuote>) {
  const quote = bookingQuote(...args);
  if (!quote.allowed) throw new Error("Booking below contribution floor");
  return quote;
}

// Server fixture only. Never infer a fee from client input or Stripe metadata.
export function isolatedBooking(intent: string | null, gross: number, currency: string) {
  if (process.env.NODE_ENV !== "test" || process.env.ISOLATED_STRIPE_REHEARSAL !== "1"
    || process.env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54321"
    || !intent?.startsWith("pi_qa_") || !process.env.QA_BOOKING_QUOTE) return null;
  const fixture = JSON.parse(process.env.QA_BOOKING_QUOTE);
  const quote = authorizeSandboxBooking(fixture.service, fixture.tip);
  if (fixture.intent !== intent || currency.toLowerCase() !== "usd" || gross !== quote.total / 100)
    throw new Error("Mismatched sandbox booking");
  return quote;
}
