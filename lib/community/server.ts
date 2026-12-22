import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isDemoMode } from "@/lib/config/runtime";
import { scopeFor,type Scope,type Community } from "./model";
import {preparePhoto,type PhotoOptions} from "./photo";

export function isolatedDatabase(){
  if (isDemoMode() || process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"") !== "https://xtgothygxfdiifolfxwa.supabase.co") throw Error("Isolated staging required");
  const db=createSupabaseAdminClient();
  if(!db) throw Error("Community unavailable");
  return db;
}

export async function ageStatus(actor:string,date?:string):Promise<string>{
  const {data,error}=await isolatedDatabase().rpc("community_age_gate",{actor_id:actor,...(date?{birth_date:date}:{})});
  if(error || typeof data!=="string") throw Error("Age check unavailable");
  return data;
}

export async function community(actor:string, op="read", target:string|null=null, content="", attachments?:File|File[],scope:Scope=scopeFor("home"),options?:PhotoOptions,token?:string,descriptions:string[]=[]):Promise<Community> {
  const db=isolatedDatabase();
  const bucket=db.storage.from("client-community");
  const files=attachments ? [attachments].flat() : [];
  const keys:string[]=[];
  const publishing=op==="post"||op==="story";
  if(files.length && (!publishing || files.length>(op==="story"?1:4) ||
    (files.length>1 && files.some(f=>f.type==="video/mp4")))) throw Error("Invalid selection");
  try {
    for(const file of files){
      if(file.size>10485760) throw Error("Invalid upload");
      const input=Buffer.from(await file.arrayBuffer());
      const video=file.type==="video/mp4";
      if(video && input.toString("ascii",4,8)!=="ftyp") throw Error("Invalid MP4");
      const bytes=video?input:await preparePhoto(input,options);
      const key=actor+"/"+crypto.randomUUID()+(video?".mp4":".webp");
      const upload=await bucket.upload(key,bytes,{contentType:video?"video/mp4":"image/webp"});
      if(upload.error) throw upload.error;
      keys.push(key);
    }
  }catch(error){
    if(keys.length)await bucket.remove(keys);
    throw error;
  }
  const media_key=publishing?JSON.stringify({keys,descriptions,token:token??crypto.randomUUID()}):null;
  const {data,error}=await db.rpc("user_social_v3",{...scope,a:actor,op,target_id:target,content,media_key});
  if(error||!data||data.duplicate){
    if(keys.length && (data?.duplicate || error?.code==="P0001"))await bucket.remove(keys);
    if(data?.duplicate)return community(actor,"read",null,"",undefined,scope);
    throw Error("Community query failed");
  }
  if(op==="delete"||scope.surface==="profile"){
    // Cleanup failure must not turn a committed deletion into a failed post action.
    try{
      const pending=await db.rpc("social_media_cleanup",{actor_id:actor});
      const paths:string[]=Array.isArray(pending.data)?pending.data.filter((v:unknown)=>typeof v==="string"&&v.startsWith(actor+"/")):[];
      if(paths.length){
        const removed=await bucket.remove(paths);
        if(!removed.error)await db.rpc("social_media_cleanup",{actor_id:actor,removed:paths});
      }
    }catch{ /* The queue is retried on the next profile visit. */ }
  }
  const result=data as Community;
  if (scope.surface === "profile" || (scope.surface === "member" && result.person)) {
    const id = scope.surface === "profile" ? actor : result.person?.id;
    const profile = await db.from("profiles").select("public_username").eq("id", id).single();
    if (profile.data) result.username = profile.data.public_username;
  }
  if(scope.surface==="studio"){
    const stats=await db.rpc("creator_insights_v1",{a:actor});
    if(!stats.error)result.insights=stats.data;
  }
  const authors = new Set(result.posts.map(post => post.author));
  if (result.person) authors.add(result.person.id);
  for (const candidate of result.suggested ?? []) authors.add(candidate.id);
  if (authors.size) {
    const { data: rows } = await db.from("profiles").select("id,profile_photo_url").in("id", [...authors]);
    const photos = new Map<string,string>();
    const paths: string[] = [];
    for (const row of rows ?? []) {
      const url = row.profile_photo_url ?? "";
      if (/^\/qa-portraits\/[a-z0-9_]+_qa\.png$/.test(url)) photos.set(row.id, url);
      if (url.startsWith(row.id + "/avatar-") && /^[a-f0-9-]+\/avatar-[a-f0-9-]+\.webp$/.test(url)) paths.push(url);
    }
    if (paths.length) {
      const signed = await bucket.createSignedUrls(paths, 300);
      for (const item of signed.data ?? []) {
        if (item.path && item.signedUrl) photos.set(item.path.split("/")[0],item.signedUrl);
      }
    }
    for (const candidate of result.suggested ?? []) candidate.avatar = photos.get(candidate.id);
    if (result.person) result.person.avatar = photos.get(result.person.id);
    for (const post of result.posts) post.avatar = photos.get(post.author);
  }
  const media=result.posts.filter(p=>p.media);
  if(media.length){
    const signed=await bucket.createSignedUrls(media.flatMap(p=>[p.media!,...(p.photos??[])]),300);
    for(const post of media){
      post.photos=(post.photos??[]).map(key=>signed.data?.find(s=>s.path===key)?.signedUrl??"").filter(Boolean);
      post.video=post.media!.endsWith(".mp4");
      post.media=signed.data?.find(s=>s.path===post.media)?.signedUrl??null;
    }
  }
  return result;
}
