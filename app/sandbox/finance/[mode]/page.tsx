import {notFound,redirect} from "next/navigation";
import {center,sandboxEnabled} from "../access";
import {Workspace} from "../workspace";
export const dynamic="force-dynamic";
export default async function Finance({params}:{params:Promise<{mode:string}>}){
  const {mode}=await params;
  if(!sandboxEnabled() || !["barber","architect"].includes(mode))notFound();
  const result=await center(mode);
  if(result.error==="Sign in to continue.")redirect("/login?redirect=/sandbox/finance/"+mode);
  if(!result.data)return <main role="alert">{result.error}</main>;
  async function submit(input:unknown){
    "use server";
    return center(mode,input);
  }
  return <Workspace initial={result.data} submit={submit}/>;
}
