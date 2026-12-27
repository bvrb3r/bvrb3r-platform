"use client";
import Link, { type LinkProps, useLinkStatus } from "next/link";
import { createContext, useContext, useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from "react";

import styles from "./community.module.css";

// The isolated dashboard already mounts its navigation shell. Even a partial
// speculative route can trigger authenticated middleware before any click.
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

function Pending({ pressed = false }: { pressed?: boolean }) {
  const { pending } = useLinkStatus();
  const active = pressed || pending;
  return <span className={styles.linkBody} data-pending={active || undefined} aria-live="polite">{active ? "Loading" : ""}</span>;
}

type SocialLinkProps = LinkProps<string> & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps<string>> & { children?: ReactNode };

// Show the existing visible pressed treatment immediately on a confirmed
// client navigation. Next's pending state takes over on slow responses.
function PreviewTab({ children, ...props }: SocialLinkProps) {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!pressed) return;
    const id = window.setTimeout(() => setPressed(false), 350);
    return () => window.clearTimeout(id);
  }, [pressed]);
  return (
    <Link {...props} prefetch={false} onNavigate={() => setPressed(true)}>
      {children}<Pending pressed={pressed} />
    </Link>
  );
}

export function SocialLink({ children, ...props }: SocialLinkProps) {
  const limited = useContext(LimitSocialPrefetch);
  if (limited && props.prefetch == null && !props.onNavigate && primaryDestination(props.href)) {
    return <PreviewTab {...props}>{children}</PreviewTab>;
  }
  if (limited && props.prefetch == null) {
    return <Link {...props} prefetch={false}>{children}<Pending /></Link>;
  }
  return <Link {...props}>{children}<Pending /></Link>;
}
