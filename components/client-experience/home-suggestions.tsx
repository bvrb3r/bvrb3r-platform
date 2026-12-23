"use client";

import { useEffect, useRef, useState } from "react";
import type { Community } from "@/lib/community/model";
import { Suggestions } from "./social-connections";

type People = NonNullable<Community["suggested"]>;

export function HomeSuggestions({ viewerId, busy, act, onDenied }: {
  viewerId?: string;
  busy: boolean;
  act: (op: string, target: string) => Promise<boolean>;
  onDenied: () => void;
}) {
  const [people, setPeople] = useState<People>([]);
  const denied = useRef(onDenied);
  useEffect(() => { denied.current = onDenied; }, [onDenied]);

  // Only mounted on the first visit or an empty Home feed. Discover handles eligibility.
  useEffect(() => {
    const controller = new AbortController();
    const body = new FormData();
    body.set("op", "read");
    if (viewerId) body.set("viewer", viewerId);
    body.set("view", "discover");
    void fetch("/api/community", {method:"POST", body, signal:controller.signal})
      .then(async response => {
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          denied.current();
          return;
        }
        if (!response.ok) return;
        const result: Community = await response.json();
        if (!controller.signal.aborted && Array.isArray(result.suggested))
          setPeople(result.suggested.slice(0, 2));
      })
      .catch(() => { /* Optional suggestions must never block Home. */ });
    return () => controller.abort();
  }, [viewerId]);

  return <Suggestions people={people} busy={busy} act={async (op, target) => {
    const done = await act(op, target);
    if (done) setPeople(list => list.filter(person => person.id !== target));
    return done;
  }} />;
}
