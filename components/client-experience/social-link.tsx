"use client";
import Link, { type LinkProps, useLinkStatus } from "next/link";
import { createContext, useContext, type AnchorHTMLAttributes, type ReactNode } from "react";

import styles from "./community.module.css";

// Enabled by the server only on the isolated dashboard. Keep the primary shell
// warm without scheduling a request for every tag, post, author or settings link.
export const LimitSocialPrefetch = createContext(false);
const primary = new Set(["home","discover","create","activity","profile","notifications","inbox"]);
const root = "/dashboard/client";

export function primaryDestination(href: LinkProps<string>["href"]) {
  if (typeof href === "string") {
    if (href === root) return true;
    const prefix = root + "?view=";
    return href.startsWith(prefix) && primary.has(href.slice(prefix.length));
  }
  const query = href.query;
  if (href.pathname !== root || href.hash || !query || typeof query !== "object") return false;
  return Object.keys(query).length === 1 && typeof query.view === "string" && primary.has(query.view);
}

function Pending() {
  const { pending } = useLinkStatus();
  return <span className={styles.linkBody} data-pending={pending || undefined} aria-live="polite">{pending ? "Loading" : ""}</span>;
}

type SocialLinkProps = LinkProps<string> & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps<string>> & { children?: ReactNode };

export function SocialLink({ children, ...props }: SocialLinkProps) {
  const limited = useContext(LimitSocialPrefetch);
  if (limited && props.prefetch == null && !primaryDestination(props.href)) {
    return <Link {...props} prefetch={false}>{children}<Pending /></Link>;
  }
  return <Link {...props}>{children}<Pending /></Link>;
}
