export type Badges = { barber: boolean; shop: boolean };
export type Entry = {
  id: string;
  edited?: string;
  quote?: { id: string; name: string; body: string };
  city?: string;
  avatar?: string;
  author: string;
  name: string;
  mine: boolean;
  badges: Badges;
  created: string;
  body: string;
  story: boolean;
  media: string | null;
  photos?: string[];
  descriptions?: string[];
  video?: boolean;
  following: boolean;
  liked: boolean;
  likes: number;
  saved: boolean;
  archived?: boolean;
  collection?: string | null;
  replies: { mine?:boolean; parent?: string | null; id?: string; removable?: boolean; name: string; body: string }[];
};
export type Community = {
  feedMore?: boolean;
  feedNext?: boolean;
  cases?:{id:string;mine:boolean;status:string;kind:string;reason?:string|null}[];
  locked?:boolean;
  mentionsOn?:boolean;
  followQueue?:(Contact & {incoming:boolean})[];
  username?: string | null;
  insights?: Record<
    7 | 30,
    {
      current: Record<string, number>;
      previous: Record<string, number>;
      top: { id: string; caption: string; interactions: number }[];
    }
  >;
  draft?: string;
  topics?: string[];
  collections?: string[] | null;
  popular?: { tag: string; total: number }[];
  people?: Contact[];
  studio?: Record<string, number>;
  inbox?: "mutual" | "off";
  readThrough?: string;
  unread?: number;
  contacts?: Contact[];
  invites?: Contact[];
  acceptRequests?: boolean;
  followers?: Contact[];
  followingList?: Contact[] | null;
  suggested?: (Contact & {matches: boolean; avatar?: string})[];
  person?: Person | null;
  messages?: { shared?: boolean; link?: string | null; id: string; body: string; created: string; mine: boolean; seen: boolean }[];
  badges: Badges;
  posts: Entry[];
  requests: Partial<Record<keyof Badges, string>>;
  events: { id?: string; kind: string; created: string; name: string; preview: string }[];
  hidden: { id: string; kind: string; name: string }[];
};

export type Contact = { id: string; name: string; unread?: number };
export type Person = Contact & {
  avatar?: string;
  mine: boolean;
  bio: string | null;
  city: string | null;
  badges: Badges;
  barberId: string | null;
  shops: { name: string; city: string }[];
  chat: boolean;
  invite?: "allowed" | "pending" | null;
  following: boolean;
  followsYou: boolean;
};
export type Scope = { term?: string; surface: string; subject: string | null; page_no: number };
export function scopeFor(
  surface: string,
  subject?: string | null,
  page?: string | number | null,
  term = "",
): Scope {
  const n = Number(page);
  return {
    ...(term ? { term: term.trim().slice(0, 80) } : {}),
    surface:
      /^(archive|connections|followers|topic|clips|create|trending|groups|studio|discover|profile|saved|nearby|following|chat|member|post)$/.test(
        surface,
      )
        ? surface
        : "home",
    subject: subject && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(subject) ? subject : null,
    page_no: Number.isInteger(n) && n >= 0 && n <= 10000 ? n : 0,
  };
}

// Several screens share the home payload but have their own navigation state.
const socialViews = new Set([
  "home",
  "following",
  "nearby",
  "trending",
  "groups",
  "topic",
  "discover",
  "create",
  "story",
  "clips",
  "inbox",
  "chat",
  "notifications",
  "post",
  "profile",
  "member",
  "edit",
  "archive",
  "followers",
  "connections",
  "studio",
  "settings",
  "access",
  "activity",
  "saved",
]);

export function socialView(value: unknown): string {
  return typeof value === "string" && socialViews.has(value) ? value : "home";
}
