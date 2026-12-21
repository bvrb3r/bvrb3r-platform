"use client";
import {useState} from "react";
import styles from "./community.module.css";

type Line={id:string;name:string;cents:number;quantity:number};
type Catalog={catalog:(Omit<Line,"quantity">&{location:string;stock:number})[];
 orders:{id:string;created:string;total_cents:number;items:Line[]}[]};
type Cart=Record<string,{quantity:number;cents:number}>;
const price=(n:number)=>new Intl.NumberFormat("en-US",{currency:"USD",style:"currency"}).format(n/100);

export function PreviewStore({initial,checkout}:{initial:Catalog;checkout:(cart:Cart,key:string)=>Promise<Catalog|null>}){
 const [data,set]=useState(initial);
 const [cart,change]=useState<Cart>({});
 const [status,notice]=useState("");
 const [key,identify]=useState("");
 const [busy,lock]=useState(false);
 const total=Object.values(cart).reduce((sum,l)=>sum+l.cents*l.quantity,0);
 async function submit(){
   if(busy||!total||!key)return;
   lock(true);
   try{
     const result=await checkout(cart,key);
     if(!result){notice("Check prices and stock. Reload the catalog to try again.");return}
     set(result);change({});identify("");notice("Test order recorded. No payment was taken.");
   }catch{notice("Confirmation unavailable. Retry this order to check its status.")}
   finally{lock(false)}
 }
 return <div className={styles.shell}><main>
   <a href="/dashboard/client">← Home</a><h1>Shop products</h1>
   <p>Staging only. Orders simulate checkout without charging a card, reserving stock or requesting fulfillment.</p>
   {!data.catalog.length&&<p>No products available.</p>}
   {data.catalog.map(p=><article className={styles.row} key={p.id}>
     <div><strong>{p.name}</strong><p>{p.location} · {price(p.cents)}</p></div>
     <label style={{marginLeft:"auto"}}>Quantity
      <select aria-label={"Quantity for "+p.name} disabled={busy} value={cart[p.id]?.quantity??0}
       onChange={e=>{
         const quantity=Number(e.target.value);
         const next={...cart};
         if(quantity)next[p.id]={quantity,cents:p.cents};else delete next[p.id];
         change(next);identify(crypto.randomUUID());notice("");
       }}>
       {Array.from({length:p.stock+1},(_,n)=><option key={n}>{n}</option>)}
      </select>
     </label>
   </article>)}
   {total>0&&<section><h2>Subtotal · {price(total)}</h2>
    <button className={styles.cta} style={{width:"100%"}} disabled={busy} onClick={submit}>{busy?"Confirming…":"Place test order"}</button></section>}
   {status&&<p role="status">{status}</p>}
   <h2>Test order history</h2>
   {!data.orders.length&&<p>No orders yet.</p>}
   {data.orders.map(o=><article key={o.id}>
    <strong>{o.created.slice(0,10)} · {price(o.total_cents)}</strong>
    {o.items.map(l=><p key={l.id}>{l.quantity} × {l.name} · {price(l.cents*l.quantity)}</p>)}
   </article>)}
 </main></div>
}
