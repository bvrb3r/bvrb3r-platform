export type Badges = {barber:boolean; shop:boolean};
export type Entry = {
 id:string; author:string; name:string; mine:boolean; badges:Badges; created:string;
 body:string; story:boolean; media:string|null; video?:boolean; following:boolean;
 liked:boolean; likes:number; saved:boolean; replies:{name:string;body:string}[]
};
export type Community = {
 badges:Badges; posts:Entry[]; requests:Partial<Record<keyof Badges,string>>;
 events:{kind:string;created:string;name:string;preview:string}[];
 hidden:{id:string;kind:string;name:string}[]
};
