import { getAuthorizedUser } from "@/lib/auth/guards";
import { isolatedDatabase } from "@/lib/community/server";
import { PreviewStore } from "@/components/client-experience/preview-store";
import { z } from "zod";

const quantities=z.record(z.string().uuid(),z.object({
  cents:z.number().int().positive(),quantity:z.number().int().min(1).max(10)
}));

async function checkout(cart:unknown,key:string){
  "use server";
  const user=await getAuthorizedUser(["client_user","barber_user","shop_owner_user"]);
  const {data,error}=await isolatedDatabase().rpc("client_store_preview",{
    a:user.id,cart:quantities.parse(cart),request_id:z.string().uuid().parse(key)
  });
  if(error)return null;
  return data;
}

async function catalog(actor:string){
  try {
    const {data,error}=await isolatedDatabase().rpc("client_store_preview",{a:actor});
    return error ? null : data;
  } catch {
    return null;
  }
}

export default async function StorePage(){
  const user=await getAuthorizedUser(["client_user","barber_user","shop_owner_user"]);
  const data=await catalog(user.id);
  if(!data)return <main role="alert">The test store is unavailable. <a href="/dashboard/client">Back to Home</a></main>;
  return <PreviewStore key={user.id} initial={data} checkout={checkout}/>;
}
