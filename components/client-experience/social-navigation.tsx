import { Heart, Home, Plus, Search, UserRound } from "lucide-react";
import { SocialLink } from "./social-link";

const root = "/dashboard/client";
const tabs = [
  ["Home", "home", Home],
  ["Discover", "discover", Search],
  ["Create", "create", Plus],
  ["Activity", "activity", Heart],
  ["Profile", "profile", UserRound],
] as const;

/** The same navigation remains available while private route content loads. */
export function SocialNavigation({active}: { active?: string }) {
  return <nav aria-label="Social navigation">
    {tabs.map(([label, key, Icon]) => (
      <SocialLink key={key} href={key === "home" ? root : {pathname:root,query:{view:key}}} aria-current={active === key ? "page" : undefined}>
        <Icon size={23} aria-hidden="true" />
        {label}
      </SocialLink>
    ))}
  </nav>;
}
