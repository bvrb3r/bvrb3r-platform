"use client";
import Link, { type LinkProps, useLinkStatus } from "next/link";
import type { AnchorHTMLAttributes, ReactNode } from "react";

import styles from "./community.module.css";

function Pending() {
  const { pending } = useLinkStatus();
  return <span className={styles.linkBody} data-pending={pending || undefined} aria-live="polite">{pending ? "Loading" : ""}</span>;
}

type SocialLinkProps = LinkProps<string> & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps<string>> & { children?: ReactNode };

export function SocialLink({ children, ...props }: SocialLinkProps) {
  // Default prefetch warms the lightweight loading shell, not the private feed.
  return <Link {...props}>{children}<Pending /></Link>;
}
