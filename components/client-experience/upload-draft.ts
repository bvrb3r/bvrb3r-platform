"use client";

export type UploadDraft={
  owner:string; token:string; files:File[]; caption:string; story:boolean;
  descriptions:string[]; square:boolean; mono:boolean; expires:number;
};
async function draftStore<T>(action:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open("social-upload-drafts",1);
    open.onupgradeneeded=()=>open.result.createObjectStore("drafts",{keyPath:"owner"});
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction("drafts","readwrite");
      tx.onabort=()=>{db.close();reject(tx.error)};
      try {
        const request=action(tx.objectStore("drafts"));
        tx.oncomplete=()=>{db.close();resolve(request.result)};
      }catch(error){tx.abort();reject(error);}
    };
  });
}
export const forgetDraft=(owner:string)=>draftStore(s=>s.delete(owner));
export const rememberDraft=(draft:UploadDraft)=>draftStore(s=>s.put(draft));
export async function readDraft(owner:string):Promise<UploadDraft|undefined>{
  const draft:UploadDraft|undefined=await draftStore(s=>s.get(owner));
  if(!draft||draft.owner!==owner)return;
  if(draft.expires<Date.now()){await forgetDraft(owner);return;}
  return draft;
}