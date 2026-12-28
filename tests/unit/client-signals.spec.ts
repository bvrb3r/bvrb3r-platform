import {afterEach,expect,it,vi} from "vitest";
import {createSupabaseBrowserClient} from "@/lib/supabase/browser";
import {resetDashboardSignals, subscribeToSignals} from "@/components/client-experience/social-signals";
vi.mock("@/lib/supabase/browser",()=>({createSupabaseBrowserClient:vi.fn()}));
afterEach(()=>{resetDashboardSignals();vi.useRealTimers();vi.clearAllMocks()});
it("coalesces private changes, catches up on rejoin and unsubscribes",async()=>{
 vi.useFakeTimers();
 const on=vi.fn(),subscribe=vi.fn(),removeChannel=vi.fn();
 const channel={on,subscribe};
 const client={auth:{getSession:async()=>({data:{session:{user:{id:"member"}}}})},channel:()=>channel,removeChannel};
 vi.mocked(createSupabaseBrowserClient).mockReturnValue(client as unknown as ReturnType<typeof createSupabaseBrowserClient>);
 const refresh=vi.fn();
 const stop=subscribeToSignals(refresh);
 await Promise.resolve();
 expect(on.mock.calls.map(c=>c[1].event)).toEqual(["INSERT","UPDATE"]);
 for(const call of on.mock.calls){
   expect(call[1].filter).toBe("recipient=eq.member");
   call[2]();
 }
 vi.advanceTimersByTime(200);
 expect(refresh).toHaveBeenCalledTimes(1);
 subscribe.mock.calls[0][0]("SUBSCRIBED");
 vi.advanceTimersByTime(200);
 // A fast first handshake already has authorized server data; reconnect must refresh.
 expect(refresh).toHaveBeenCalledTimes(1);
 subscribe.mock.calls[0][0]("SUBSCRIBED");
 vi.advanceTimersByTime(200);
 expect(refresh).toHaveBeenCalledTimes(2);
 on.mock.calls[0][2]();
 stop();
 vi.advanceTimersByTime(200);
 expect(refresh).toHaveBeenCalledTimes(2);
 expect(removeChannel).toHaveBeenCalledWith(channel);
});

function channels() {
  vi.useFakeTimers();
  let id = "first";
  const all: { on: ReturnType<typeof vi.fn>; subscribe: ReturnType<typeof vi.fn> }[] = [];
  const unsubscribe = vi.fn(), removeChannel = vi.fn();
  const onAuthStateChange = vi.fn((callback: (event:string,session:null) => void) => ({data:{subscription:{unsubscribe}},callback}));
  const client = {
    auth: {getSession: async () => ({data:{session:{user:{id}}}}), onAuthStateChange},
    channel: vi.fn(() => {
      const c = {on:vi.fn(),subscribe:vi.fn()};
      all.push(c);
      return c;
    }),
    removeChannel,
  };
  vi.mocked(createSupabaseBrowserClient).mockReturnValue(client as unknown as ReturnType<typeof createSupabaseBrowserClient>);
  return {all, removeChannel, unsubscribe, onAuthStateChange, switchTo: (next:string) => { id=next; }};
}

it("uses a single channel across rapid same-viewer dashboard changes", async () => {
  const c = channels();
  const inactive = vi.fn(), current = vi.fn();
  for (let i=0; i<20; i++){
    const leave = subscribeToSignals(inactive,"first");
    await vi.advanceTimersByTimeAsync(75);
    leave();
    await vi.advanceTimersByTimeAsync(300);
  }
  const leave = subscribeToSignals(current,"first");
  expect(c.all).toHaveLength(1);
  c.all[0].on.mock.calls[0][2]();
  await vi.advanceTimersByTimeAsync(200);
  expect(current).toHaveBeenCalledOnce();
  expect(inactive).not.toHaveBeenCalled();
  leave();
  await vi.advanceTimersByTimeAsync(3001);
  expect(c.removeChannel).toHaveBeenCalledOnce();
  expect(c.unsubscribe).toHaveBeenCalledOnce();
});

it("coalesces an update during a navigation gap into one authorized refresh", async () => {
  const c = channels(), refresh = vi.fn();
  const leave = subscribeToSignals(refresh,"first");
  await vi.advanceTimersByTimeAsync(10);
  leave();
  for (const [, , changed] of c.all[0].on.mock.calls) changed();
  await vi.advanceTimersByTimeAsync(250);
  expect(refresh).not.toHaveBeenCalled();
  const next = vi.fn();
  const stop = subscribeToSignals(next,"first");
  expect(next).toHaveBeenCalledOnce();
  stop();
  resetDashboardSignals();
  expect(c.removeChannel).toHaveBeenCalledOnce();
});

it("detaches previous viewers and clears pending notifications on sign-out", async () => {
  const c = channels(), old = vi.fn(), current = vi.fn();
  const stop = subscribeToSignals(old,"first");
  await vi.advanceTimersByTimeAsync(10);
  c.all[0].on.mock.calls[0][2]();
  c.switchTo("second");
  subscribeToSignals(current,"second");
  stop();
  await vi.advanceTimersByTimeAsync(250);
  expect(c.removeChannel).toHaveBeenCalledWith(c.all[0]);
  expect(c.all[1].on.mock.calls[0][1].filter).toBe("recipient=eq.second");
  c.all[1].on.mock.calls[0][2]();
  c.onAuthStateChange.mock.calls[1][0]("SIGNED_OUT",null);
  await vi.advanceTimersByTimeAsync(4000);
  expect(current).not.toHaveBeenCalled();
  expect(old).not.toHaveBeenCalled();
  expect(c.removeChannel).toHaveBeenCalledTimes(2);
  expect(c.unsubscribe).toHaveBeenCalledTimes(2);
});

it("refuses a channel if the local session and server-confirmed viewer differ", async () => {
  const c = channels();
  subscribeToSignals(vi.fn(),"second");
  await vi.advanceTimersByTimeAsync(10);
  expect(c.all).toHaveLength(0);
  expect(c.unsubscribe).toHaveBeenCalledOnce();
  subscribeToSignals(vi.fn(),"first");
  await vi.advanceTimersByTimeAsync(10);
  expect(c.all).toHaveLength(1);
  resetDashboardSignals();
  expect(c.removeChannel).toHaveBeenCalledOnce();
});
