import {afterEach,expect,it,vi} from "vitest";
import {createSupabaseBrowserClient} from "@/lib/supabase/browser";
import {subscribeToSignals} from "@/components/client-experience/social-signals";
vi.mock("@/lib/supabase/browser",()=>({createSupabaseBrowserClient:vi.fn()}));
afterEach(()=>{vi.useRealTimers();vi.clearAllMocks()});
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
