import { expect, it } from "vitest";
import { authorizeSandboxBooking, bookingQuote } from "../../lib/fintech/booking-quote";
import { calculatePaymentRouting } from "../../lib/fintech/domain";

it("protects the floor and rejects invalid bookings before capture", () => {
  expect(bookingQuote(3500, 0)).toMatchObject({fee:317, total:3817, barber:3500, contribution:129});
  expect(bookingQuote(3500, 700).contribution).toBe(104);
  expect(authorizeSandboxBooking(3500, 0, {actualCardCost:220}).contribution).toBe(50);
  expect(() => authorizeSandboxBooking(3500, 0, {actualCardCost:221})).toThrow();
  expect(() => authorizeSandboxBooking(3500, 0, {bookings:1,payouts:1})).toThrow();
  for(const value of [-1, 0.5, NaN, Infinity, 100000000]){
    expect(() => authorizeSandboxBooking(value, 0)).toThrow();
    expect(() => authorizeSandboxBooking(3500, value)).toThrow();
  }
});

it("checks 120000 combinations of ticket, tip, processing rate and payout frequency", () => {
  let total = 0;
  for (const [bookings,payouts] of [[100,4],[10,4],[1,1],[100,100]]) {
    for (const cardBps of [290,440,540]) {
      let blocked=0, negative=0, belowTarget=0;
      for(let i=0;i<1000;i++){
        const service=500+i*25;
        for(const percent of [0,5,10,15,18,20,25,30,50,100]){
          const tip=Math.round(service*percent/100);
          const q=bookingQuote(service,tip,{cardBps,bookings,payouts});
          total++;
          const gross=service+tip+159+Math.round(service*9/200);
          const available=gross-service-tip-Math.floor((gross*cardBps+5000)/10000)-30
            -Math.ceil((service+tip)/400)-Math.ceil(payouts*25/bookings)
            -Math.ceil(200/bookings)-Math.ceil(gross/200)-15;
          if(q.contribution!==available || q.total!==gross || q.allowed!==(available>=50))
            throw Error(JSON.stringify(q));
          if(available<0) negative++;
          if(!q.allowed){blocked++;continue;}
          if(available<100) belowTarget++;
          const route=calculatePaymentRouting({
            paymentType:"booking",paymentStatus:"captured",grossAmount:gross/100,
            serviceAmount:service/100,tipAmount:tip/100,clientBookingFee:q.fee/100,
            platformFeeAmount:q.fee/100,providerFeeAmount:q.card/100,routingModel:"freelance",
            barberReady:true,shopReady:true,appointmentCompleted:true
          });
          if(Math.round(route.barberPayoutAmount*100)!==service+tip || route.shopSplitAmount!==0 ||
            Math.round(route.platformFeeAmount*100)!==q.fee || q.barber!==service+tip)
            throw Error(JSON.stringify(q));
        }
      }
      console.info("fee-grid", bookings,payouts,cardBps,blocked,negative,belowTarget);
    }
  }
  expect(total).toBe(120000);
});

it("preserves the dollar target across cent prices and whole percent tips in the standard cohort",()=>{
  let minimum=Infinity;
  for(let s=1500;s<=10000;s++)for(let t=0;t<=20;t++){
    const tip=Math.round(s*t/100);
    const q=authorizeSandboxBooking(s,tip);
    if(q.barber!==s+tip || q.fee!==159+Math.round(s*9/200))throw Error("invalid quote");
    minimum=Math.min(minimum,q.contribution);
  }
  expect(minimum).toBe(100);
});
