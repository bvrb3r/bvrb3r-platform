import {fireEvent,render,screen} from "@testing-library/react";
import {it,expect,vi} from "vitest";
import {SandboxLedger} from "../../qa/isolated/funded-checkout";
import {CheckoutPreview,FinancePreview} from "../../qa/isolated/financial-preview";

it("shows full client pricing, suppresses double clicks and withholds disputed forecasts",()=>{
  const a=new SandboxLedger();
  a.fund("receipt","qa","2026-12",2300,"settled");
  const q=a.checkout("payment","qa","2026-12","w",5500,700,290);
  const confirm=vi.fn();
  const {rerender}=render(<CheckoutPreview quote={q} confirm={confirm}/>);
  for(const amount of ["$55.00","$7.00","$4.07","$66.07"])expect(screen.getByText(amount)).toBeTruthy();
  const btn=screen.getByRole("button");
  fireEvent.click(btn);
  fireEvent.click(btn);
  expect(confirm).toHaveBeenCalledTimes(1);
  rerender(<CheckoutPreview quote={null} confirm={confirm}/>);
  expect(screen.queryByRole("button")).toBeNull();
  a.verify("payment",6607,222,true);
  rerender(<FinancePreview summary={a.report("qa","2026-12")}/>);
  expect(screen.getByText("$21.95")).toBeTruthy();
  a.verify("payment",6607,222,true,true);
  rerender(<FinancePreview summary={a.report("qa","2026-12")}/>);
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.queryByText("$21.95")).toBeNull();
  a.close();
});
