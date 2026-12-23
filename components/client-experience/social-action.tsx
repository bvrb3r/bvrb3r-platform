"use client";

import { useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "children"> & {
  action: () => Promise<boolean>;
  pendingLabel: ReactNode;
  children: ReactNode;
};

/** Local pending acknowledgement before the shared mutation queue begins. */
export function SocialAction({ action, pendingLabel, children, disabled, ...props }: Props) {
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  return <button {...props} type="button" disabled={disabled || pending} aria-busy={pending || undefined} onClick={async () => {
    if (inFlight.current || disabled) return;
    inFlight.current = true;
    setPending(true);
    try { await action(); }
    finally { inFlight.current = false; setPending(false); }
  }}>{pending ? pendingLabel : children}</button>;
}
