import {createSupabaseBrowserClient} from "@/lib/supabase/browser";

export function subscribeToSignals(refresh:()=>void){
 const client=createSupabaseBrowserClient();
 if(!client)return ()=>{};
 let closed=false;
 let remove=()=>{};
 let timer:ReturnType<typeof setTimeout>;
 const request=()=>{
   clearTimeout(timer);
   timer=setTimeout(()=>{if(!closed)refresh()},180);
 };
 void client.auth.getSession().then(({data})=>{
   const id=data.session?.user.id;
   if(closed||!id)return;
   const channel=client.channel("social:"+id);
   for(const event of ["INSERT","UPDATE"] as const){
     const filter={schema:"social_updates",table:"social_signals",filter:"recipient=eq."+id};
     if(event==="INSERT")channel.on("postgres_changes",{...filter,event:"INSERT"},request);
     else channel.on("postgres_changes",{...filter,event:"UPDATE"},request);
   }
   channel.subscribe(status=>{if(status==="SUBSCRIBED")request()});
   remove=()=>{void client.removeChannel(channel)};
 }).catch(()=>{/* Periodic reads continue if the session cannot be restored. */});
 return ()=>{closed=true;clearTimeout(timer);remove()};
}
