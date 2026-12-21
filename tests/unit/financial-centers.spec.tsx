import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import {Workspace} from "@/app/sandbox/finance/workspace";
const ticket={id:"caseA",version:"0/2",reason:"quality",party:"barber",contract:true,verified:false,approved:true,
 independent:false,refund:6607,fee:222,assigned:0,credit:0,reversed:6200,reversalDue:0,hold:true,
 exposure:222,opened:"2026-12-21T00:00:00Z",decision:"pending",notes:[]};
const initial={mode:"barber" as const,cases:[ticket],summary:{available:6200,pending:3700},payouts:[]};
it("shows barber earnings and only accepts one statement during submission",async()=>{
 const submit=vi.fn().mockResolvedValue({data:initial});
 render(<Workspace initial={initial} submit={submit}/>);
 expect(screen.getAllByText("$62.00").length).toBeGreaterThan(0);
 expect(screen.getByText("$37.00")).toBeTruthy();
 expect(screen.queryByText("Approve responsibility")).toBeNull();
 fireEvent.change(screen.getByRole("textbox"),{target:{value:"Booking evidence"}});
 const btn=screen.getByText("Submit evidence");
 fireEvent.click(btn);fireEvent.click(btn);
 await waitFor(()=>expect(screen.getByText("Saved in the sandbox.")).toBeTruthy());
 expect(submit).toHaveBeenCalledTimes(1);
});
it("blocks the original appeal reviewer",()=>{
 render(<Workspace initial={{...initial,mode:"architect",cases:[{...ticket,decision:"appeal"}]}} submit={vi.fn()}/>);
 expect(screen.getByText(/Another reviewer/)).toBeTruthy();
 expect(screen.queryByRole("textbox")).toBeNull();
});
it("requires verification before offering approval",()=>{
 render(<Workspace initial={{...initial,mode:"architect"}} submit={vi.fn()}/>);
 expect(screen.getByText("Record evidence check")).toBeTruthy();
 expect(screen.queryByText("Approve responsibility")).toBeNull();
});
