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
export function makeMediaResolver(now: () => number = Date.now) {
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
    const missing = paths.filter(path => !urls.has(path));
    if (missing.length) {
      for (const item of await issue(missing)) {
        if (!item.path || !item.signedUrl || !missing.includes(item.path)) continue;
        urls.set(item.path, item.signedUrl);
        // The signed lifetime is 300s. Bound reuse to 45s within this server
        // worker, for this viewer only, and never extend expiry on a hit.
        if (timing && now() < started + 45000) {
          if (entries.size >= 256) entries.delete(entries.keys().next().value!);
          entries.set(key(item.path), { expires: started + 45000, url: item.signedUrl });
        }
      }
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
