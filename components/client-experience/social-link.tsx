"use client";
import Link, { type LinkProps, useLinkStatus } from "next/link";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import styles from "./community.module.css";

function Pending() {
  const { pending } = useLinkStatus();
  return <span className={styles.linkBody} data-pending={pending || undefined} aria-live="polite">{pending ? "Loading" : ""}</span>;
}

export function SocialLink({ children, ...props }: LinkProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps> & { children?: ReactNode }) {
  // Default prefetch warms the lightweight loading shell, not the private feed.
  return <Link {...props}>{children}<Pending /></Link>;
}
