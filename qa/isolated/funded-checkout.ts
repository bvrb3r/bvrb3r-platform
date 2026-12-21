import { DatabaseSync } from "node:sqlite";
import { bookingQuote } from "../../lib/fintech/booking-quote";

// Synthetic USD ledger. One settled subscription per account and month.
// Separate from the production payment path. No network or payout credentials.
export class SandboxLedger {
  private db: DatabaseSync;
  constructor(path = ":memory:") {
    if (process.env.NODE_ENV !== "test") throw Error("QA only");
    this.db=new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS funds (
        receipt TEXT PRIMARY KEY, owner TEXT, month TEXT, net INTEGER, active INTEGER,
        UNIQUE(owner,month));
      CREATE TABLE IF NOT EXISTS sales (
        id TEXT PRIMARY KEY, receipt TEXT, window TEXT, fingerprint TEXT,
        gross INTEGER, barber INTEGER, fee INTEGER, card INTEGER,
        covered INTEGER, contribution INTEGER, state TEXT);
      CREATE TABLE IF NOT EXISTS batches (
        receipt TEXT, window TEXT, cents INTEGER, PRIMARY KEY(receipt,window));
    `);
  }
  close(){this.db.close();}
  private atomic<T>(fn:()=>T){
    this.db.exec("BEGIN IMMEDIATE");
    try {const result=fn(); this.db.exec("COMMIT"); return result;}
    catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  fund(receipt:string,owner:string,month:string,net:number,status:"settled"|"pending"|"refunded"){
    if(!receipt || !owner || !/^\d{4}-(0[1-9]|1[012])$/.test(month) ||
      !Number.isSafeInteger(net) || net<0 || net>99999999)throw Error("invalid funding");
    this.atomic(()=>{
      const old=this.db.prepare("SELECT * FROM funds WHERE receipt=?").get(receipt);
      if(old && (old.owner!==owner || old.month!==month || old.net!==net))throw Error("receipt conflict");
      if(status==="pending")return;
      const active=status==="settled"?1:0;
      if(!old)this.db.prepare("INSERT INTO funds VALUES (?,?,?,?,?)").run(receipt,owner,month,net,active);
      if(!active)this.db.prepare("UPDATE funds SET active=0 WHERE receipt=?").run(receipt);
    });
  }
  checkout(id:string,owner:string,month:string,window:string,service:number,tip:number,cardBps:number){
    if(!id || !window || !Number.isInteger(cardBps) || cardBps<290)throw Error("missing cost or reference");
    const q=bookingQuote(service,tip,{bookings:1,payouts:1,cardBps});
    return this.atomic(()=>{
      const f=this.db.prepare("SELECT * FROM funds WHERE owner=? AND month=? AND active=1").get(owner,month);
      if(!f)throw Error("funding unavailable");
      const fingerprint=JSON.stringify([owner,month,window,service,tip,cardBps]);
      const prior=this.db.prepare("SELECT * FROM sales WHERE id=?").get(id);
      if(prior?.state==="review")throw Error("review required");
      if(prior && prior.fingerprint!==fingerprint)throw Error("checkout conflict");
      if(this.db.prepare("SELECT 1 FROM batches WHERE receipt=? AND window=?").get(f.receipt,window))
        throw Error("closed window");
      const used=this.db.prepare("SELECT coalesce(sum(covered),0) AS spent,count(*) AS n FROM sales WHERE receipt=?").get(f.receipt)!;
      const exists=this.db.prepare("SELECT 1 FROM sales WHERE receipt=? AND window=?").get(f.receipt,window);
      if(!prior && Number(f.net)<200)throw Error("monthly funding insufficient");
      const fixed=(used.n?0:200)+(exists?0:25);
      const covered=prior?Number(prior.covered):Math.min(fixed,Number(f.net)-Number(used.spent));
      const contribution=prior?Number(prior.contribution):q.contribution+225-fixed+covered;
      if(contribution<50)throw Error("below floor");
      if(!prior)this.db.prepare("INSERT INTO sales VALUES (?,?,?,?,?,?,?,?,?,?,'pending')")
        .run(id,f.receipt,window,fingerprint,q.total,q.barber,q.fee,q.card,covered,contribution);
      return {...q,account:0,payout:Math.ceil(q.barber/400),covered,contribution,
        fixedOutstanding:q.contribution+225-contribution,allowed:true,meetsTarget:contribution>=100};
    });
  }
  verify(id:string,gross:number,card:number,completed:boolean,exception=false){
    this.atomic(()=>{
      const row=this.db.prepare("SELECT * FROM sales WHERE id=?").get(id);
      if(!row)throw Error("unknown sale");
      const failed=exception || row.card!==card || row.gross!==gross;
      if(failed || (completed && row.state==="pending"))
        this.db.prepare("UPDATE sales SET state=? WHERE id=?").run(failed?"review":"ready",id);
    });
  }
  // A batch record represents a simulated payout instruction only.
  batch(owner:string,month:string,window:string){
    return this.atomic(()=>{
      const f=this.db.prepare("SELECT * FROM funds WHERE owner=? AND month=? AND active=1").get(owner,month);
      if(!f)throw Error("funding unavailable");
      const rows=this.db.prepare("SELECT * FROM sales WHERE receipt=? AND window=?").all(f.receipt,window);
      if(!rows.length || rows.some(r=>r.state!=="ready"))throw Error("batch held");
      const cents=rows.reduce((n,r)=>n+Number(r.barber),0);
      const result=this.db.prepare("INSERT INTO batches VALUES (?,?,?) ON CONFLICT DO NOTHING").run(f.receipt,window,cents);
      return {cents,created:result.changes===1};
    });
  }
  report(owner:string,month:string){
    return this.db.prepare(`SELECT active,net,coalesce(sum(covered),0) spent,
      sum(barber) barber,sum(contribution) contribution,
      sum(CASE WHEN state='review' OR active=0 THEN 1 ELSE 0 END) alerts
      FROM funds JOIN sales USING(receipt) WHERE owner=? AND month=? GROUP BY receipt`).get(owner,month);
  }
}
