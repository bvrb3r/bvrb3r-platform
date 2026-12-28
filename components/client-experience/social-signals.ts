import {createSupabaseBrowserClient} from "@/lib/supabase/browser";

function connect(refresh:()=>void, expected?:string, rejected?:()=>void){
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
   if(closed)return;
   if(!id || (expected && id!==expected)){rejected?.();return;}
   const channel=client.channel("social:"+id);
   for(const event of ["INSERT","UPDATE"] as const){
     const filter={schema:"social_updates",table:"social_signals",filter:"recipient=eq."+id};
     if(event==="INSERT")channel.on("postgres_changes",{...filter,event:"INSERT"},request);
     else channel.on("postgres_changes",{...filter,event:"UPDATE"},request);
   }
   // The server just supplied this view. Catch up on reconnect or a slow first handshake.
   const started = Date.now();
   let subscribed = false;
   channel.subscribe(status => {
     if (status !== "SUBSCRIBED") return;
     if (subscribed || Date.now() - started > 2000) request();
     subscribed = true;
   });
   remove=()=>{void client.removeChannel(channel)};
 }).catch(()=>{rejected?.(); /* Periodic reads still run. */});
 return ()=>{closed=true;clearTimeout(timer);remove()};
}

// A preview dashboard navigation replaces the screen component. Keep one
// connection briefly across this handoff. Only an invalidation bit survives
// a gap, never event contents, credentials or the outgoing page's callbacks.
type Subscription = {
  viewer: string;
  listeners: Set<() => void>;
  close: () => void;
  stopAuth?: () => void;
  idle?: ReturnType<typeof setTimeout>;
  dirty: boolean;
};
let active: Subscription | undefined;

export function resetDashboardSignals(viewer?: string) {
  if (active && active.viewer !== viewer) active.close();
}

function openDashboard(viewer: string) {
  const client = createSupabaseBrowserClient();
  if (!client) return;
  const entry: Subscription = {
    viewer, listeners: new Set(), dirty: false,
    close() {
      if (active !== entry) return;
      active = undefined;
      clearTimeout(entry.idle);
      entry.listeners.clear();
      entry.stopAuth?.();
      stopChannel();
    },
  };
  active = entry;
  const stopChannel = connect(() => {
    if (active !== entry) return;
    if (!entry.listeners.size) entry.dirty = true;
    else for (const notify of entry.listeners) notify();
  }, viewer, entry.close);
  const auth = client.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" || session?.user.id !== viewer) entry.close();
  });
  entry.stopAuth = () => auth.data.subscription.unsubscribe();
  if (active !== entry) { entry.stopAuth(); return; }
  return entry;
}

export function subscribeToSignals(refresh: () => void, previewViewer?: string) {
  resetDashboardSignals(previewViewer);
  if (!previewViewer) return connect(refresh);
  const entry = active ?? openDashboard(previewViewer);
  if (!entry) return () => {};
  clearTimeout(entry.idle);
  const listener = () => refresh();
  entry.listeners.add(listener);
  if (entry.dirty) {
    entry.dirty = false;
    refresh();
  }
  return () => {
    if (active !== entry || !entry.listeners.delete(listener)) return;
    if (!entry.listeners.size) entry.idle = setTimeout(entry.close, 3000);
  };
}
