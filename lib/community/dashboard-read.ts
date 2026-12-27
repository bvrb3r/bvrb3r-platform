// Isolated staging only. These counters exclude credentials, paths and user data.
export type DashboardTiming = {
  guardMs: number;
  queueMs: number;
  queryMs: number;
  mediaMs: number;
  totalMs: number;
  requested: number;
  reused: number;
  portraitMs?: number;
  portraitsRequested?: number;
  portraitsReused?: number;
  portraitsMissing?: number;
};

export type PortraitRow = {
  id: string;
  public_username: string | null;
  profile_photo_url: string | null;
};

export function isDashboardPreview() {
  return process.env.VERCEL_ENV === "preview"
    && process.env.VERCEL_GIT_COMMIT_REF === "staging/client-first-20261221"
    && process.env.NEXT_PUBLIC_SUPABASE_URL === "https://xtgothygxfdiifolfxwa.supabase.co";
}

export function startDashboardTiming(guardMs: number): DashboardTiming {
  return { guardMs: Math.round(guardMs), queueMs: 0, queryMs: 0, mediaMs: 0, totalMs: 0, requested: 0, reused: 0 };
}

type Link = { path: string | null; signedUrl: string | null };

// Only for immutable media in a freshly authorized snapshot. Caller must supply
// the paths returned by the database on THIS read. Never cache eligibility,
// account records, feed results, drafts, messages or a decision to allow access.
export function makeMediaResolver(now: () => number = Date.now, reuseMs = 45000) {
  // Only server-assigned immutable photo paths can use the longer window.
  // Signatures remain valid for 300 seconds. Reserve at least 90 seconds
  // for delivery, and keep the original cap for videos and unknown paths.
  const immutablePhoto = /^[a-f0-9-]{36}\/(?:avatar-)?[a-f0-9-]{36}\.webp$/;
  const lifetime = (path: string) =>
    Math.min(immutablePhoto.test(path) ? 210000 : 150000, Math.max(0, reuseMs));
  const pending = new Map<string, Promise<Link[]>>();
  const entries = new Map<string, { expires: number; url: string }>();
  return async function resolve(
    viewer: string,
    paths: string[],
    issue: (missing: string[]) => Promise<Link[]>,
    timing?: Pick<DashboardTiming, 'requested' | 'reused'>,
  ) {
    const urls = new Map<string, string>();
    const started = now();
    const key = (path: string) => JSON.stringify([viewer, path]);
    if (timing) {
      for (const [k, value] of entries) if (value.expires <= started) entries.delete(k);
      timing.requested += paths.length;
      for (const path of paths) {
        const item = entries.get(key(path));
        if (item) {
          urls.set(path, item.url);
          timing.reused++;
        }
      }
    }
    const missing = Array.from(new Set(paths.filter(path => !urls.has(path))));
    if (missing.length) {
      // A Profile and a feed can overlap without requesting identical batches.
      // A request may join only its own viewer's currently authorized paths.
      const joined = new Map<Promise<Link[]>, Set<string>>();
      const fresh: string[] = [];
      for (const path of missing) {
        const task = timing && pending.get(key(path));
        if (!task) fresh.push(path);
        else {
          const subset = joined.get(task) ?? new Set<string>();
          subset.add(path);
          joined.set(task, subset);
        }
      }
      const own = fresh.length ? issue(fresh) : undefined;
      if (own && timing) {
        for (const path of fresh) {
          if (pending.size >= 256) break;
          pending.set(key(path), own);
        }
      }
      const collect = async (task: Promise<Link[]>, subset: Set<string>, owner: boolean) => {
        try {
          for (const { path, signedUrl } of await task) {
            if (!path || !signedUrl || !subset.has(path) || urls.has(path)) continue;
            urls.set(path, signedUrl);
            if (timing && !owner) timing.reused++;
            const expires = started + lifetime(path);
            if (timing && owner && now() < expires) {
              if (entries.size >= 256) entries.delete(entries.keys().next().value!);
              entries.set(key(path), { expires, url: signedUrl });
            }
          }
        } finally {
          if (owner && timing) for (const path of subset) {
            if (pending.get(key(path)) === task) pending.delete(key(path));
          }
        }
      };
      await Promise.all([
        ...Array.from(joined, ([task, subset]) => collect(task, subset, false)),
        own && collect(own, new Set(fresh), true),
      ]);
    }
    return urls;
  };
}

/** One queue per authorized render. Never combine work from different requests.
 * Coalesce portrait and post misses that arrive in the same turn, then return
 * only the paths requested by each caller. Late calls start their own batch.
 */
export function batchSigning(issue: (paths: string[]) => Promise<Link[]>) {
  const pending = new Set<string>();
  let work: Promise<Link[]> | undefined;
  return async (paths: string[]): Promise<Link[]> => {
    paths.forEach(path => pending.add(path));
    work ??= Promise.resolve().then(() => {
      const batch = [...pending];
      pending.clear();
      work = undefined;
      return issue(batch);
    });
    const rows = await work;
    return rows.filter(item => item.path && paths.includes(item.path));
  };
}
