import type { Route } from "next";
import {
  CircleUserRound,
  Heart,
  Home,
  SquarePlus,
  Search,

  UserRound,
  type LucideIcon
} from "lucide-react";

export type ClientAppTab = "home" | "clips" | "search" | "culture" | "messages" | "more" | "activity" | "profile";
export type ClientAppMode = "client" | "guest";

export const CLIENT_PRIMARY_TAB_HREFS = {
  home: "/dashboard/client",
  clips: "/dashboard/client?view=clips" as Route,
  search: "/dashboard/client/search",
  culture: "/dashboard/client/culture",
  messages: "/dashboard/client/messages",
  more: "/dashboard/client/more",
  activity: "/dashboard/client/activity",
  profile: "/dashboard/client/profile"
} as const satisfies Record<ClientAppTab, Route>;

export const CLIENT_PRIMARY_NAV_ITEMS: Array<{
  key: ClientAppTab;
  href: Route;
  label: string;
  icon: LucideIcon;
}> = [
  { key: "home", href: CLIENT_PRIMARY_TAB_HREFS.home, label: "Home", icon: Home },
  { key: "search", href: "/dashboard/client?view=discover" as Route, label: "Discover", icon: Search },
  { key: "culture", href: "/dashboard/client?view=create" as Route, label: "Create", icon: SquarePlus },
  { key: "activity", href: "/dashboard/client?view=activity" as Route, label: "Activity", icon: Heart },
  { key: "profile", href: "/dashboard/client?view=profile" as Route, label: "Profile", icon: CircleUserRound }
];

export const GUEST_CLIENT_NAV_ITEMS: Array<{
  key: ClientAppTab;
  href: Route;
  label: string;
  icon: LucideIcon;
}> = [
  { key: "search", href: "/discover?entry=guest" as Route, label: "Explore", icon: Search },
  { key: "home", href: "/" as Route, label: "Account", icon: UserRound },
  { key: "profile", href: "/booking/new?source=guest_discovery" as Route, label: "Book", icon: CircleUserRound }
];
