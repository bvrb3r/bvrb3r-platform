import sharp from "sharp";
import { getCurrentUserFromServer } from "@/lib/auth/session";
import { isRoleAllowed } from "@/lib/auth/roles";
import { isolatedDatabase, ageStatus } from "@/lib/community/server";

async function change(req:Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin) return new Response(null,{status:403});
  const {user,authenticated,mode} = await getCurrentUserFromServer();
  if (mode!=="supabase" || !authenticated || user.accountStatus!=="active" ||
    !isRoleAllowed(user.role,["client_user","barber_user","shop_owner_user"])) return new Response(null,{status:403});
  try {
    if(await ageStatus(user.id)!=="eligible") return new Response(null,{status:403});
    const db=isolatedDatabase();
    const bucket=db.storage.from("client-community");
    const {data:row,error}=await db.from("profiles").select("profile_photo_url").eq("id",user.id).single();
    if(error || !row) return new Response(null,{status:503});
    const previous=row.profile_photo_url;
    const owned=previous?.startsWith(user.id+"/avatar-") && /^[a-f0-9-]+\/avatar-[a-f0-9-]+\.webp$/.test(previous);
    if(previous && !owned && !previous.startsWith("/qa-portraits/")) return new Response(null,{status:409});
    let next:string|null=null;
    if(req.method==="POST"){
      if(Number(req.headers.get("content-length"))>3600000) return new Response(null,{status:413});
      const file=(await req.formData()).get("photo");
      if(!(file instanceof File)||!file.size||file.size>3500000) return new Response(null,{status:400});
      const photo=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:24000000});
      const meta=await photo.metadata();
      if(!["jpeg","png","webp"].includes(meta.format??"")||(meta.pages??1)>1) return new Response(null,{status:415});
      const bytes=await photo.rotate().resize(480,480,{fit:"cover"}).webp().toBuffer();
      next=user.id+"/avatar-"+crypto.randomUUID()+".webp";
      const upload=await bucket.upload(next,bytes,{contentType:"image/webp"});
      if(upload.error) return new Response(null,{status:503});
    }
    const update=db.from("profiles").update({profile_photo_url:next}).eq("id",user.id);
    const saved=await (previous===null?update.is("profile_photo_url",null):update.eq("profile_photo_url",previous)).select("id").single();
    if(saved.error || !saved.data){
      if(next) await bucket.remove([next]);
      return new Response(null,{status:409});
    }
    if(owned && previous) await bucket.remove([previous]);
    return new Response(null,{status:204});
  }catch{return new Response(null,{status:400});}
}

export { change as POST, change as DELETE };
