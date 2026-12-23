# Social foundation hardening — Dec 23, 2026

Scope: protected staging/client-first-20261221 only; isolated Supabase project. Production main, Square, bookings and live funds remain untouched.

## Change and verification
- Like/save states and counts reflect the latest local intent immediately, reconcile against canonical server responses, and roll back on failure. Coalesce repeated pending taps per reaction/target and serialize network mutations so an older response cannot override a newer intent.
- Comment/quote: immediate local focus/progress; duplicate submit guard; preserve comment text on failure. Retain existing authorization and server validation. Never report an unconfirmed write as successful.
- Social navigation: Next client links with pending interaction feedback (not a promise of instant remote loading); Discover search uses client form navigation and a responsive minmax/auto grid.
- Create: inviting copy, creator identity, compact media picker and prominent Publish ahead of draft utilities. Existing media and draft safeguards retained.
- Profile: uploaded image or accessible account-initial fallback; never generate an identity portrait. Jordan, Zara, and Simone had no stored photo in a read-only staging check.
- Include feedback, queue, social-first, and community regression checks in the deployment gate.

Evidence:
- Six targeted Vitest suites: 42/42 passing; includes 200 rapid intents collapsed to one waiting write, failure rollback, alternating intents, comment duplicate suppression and retry, quote focus, and four permission combinations.
- Seven existing staging fixture accounts × eight surfaces × five runs = 280 validated database read payloads, including 35 correct self-profile checks (four batches concurrently plus initial batch). Direct SQL checks do not certify HTTP latency, actual UI sessions, or concurrent writes.
- Live old staging build observed in authorized browser; one Discover click-to-visible-heading sample about 1.95s including automation overhead. This is baseline only, not p95.
- Initial local optimized compile completed; full build stopped during type/lint due to default Node heap exhaustion. A retry with expanded heap compiled successfully again but the worker was killed during type/lint. Full hosted exact-SHA build + certification remain required.
- Seven existing QA identities passed rollback-only post, repeated idempotent likes/saves, unlikes/unsaves, reply, quote, removal and deletion. Independent follow-up found zero residual test posts. Database operations are not real browser sessions.
- Broader 41-suite run initially 274/288 passing. Baseline replay reproduced all 14 failures in three suites: missing ageStatus mock, stale first-handshake realtime expectation, and stale Featured Culture heading expectation. The follow-up updates only those tests and adds a negative age eligibility check; all three repaired suites pass 35/35. These new checks are now mandatory in the deployment gate.

## Independent review lenses (AI assessment, not interviewed humans)
Professional: promising simple social shell and bounded role access; fail release certification until exact preview passes device/accessibility matrix, persistence/error recovery, auth/privacy/negative tests, measured latency and repeatable CI.
Everyday: familiar navigation and clear account identity; waiting, wrapped labels, weak Create and blank avatar were friction; confirm first-time use and repeated posting with real invited humans, not just synthetic identities. Preserve Activity, Notifications and Messages rather than redesign.

## Release gates (proposed acceptance targets)
1. Exact SHA preview READY; all mandatory CI checks and regression suites pass; no unresolved critical/high errors or warnings affecting the experience. Rollback verified.
2. Immediate local tap acknowledgment p95 <=100ms and route transition feedback <=100ms; warm route content p95 <=500ms and cold route content p95 <=1500ms on a defined baseline network/device; report slow-network separately. Collect timestamped traces, not automation wall-clock alone.
3. Device matrix: 320/360/375/390/414/430/768/1024/1440 CSS pixels, portrait/landscape, zoom, system text sizing; Safari iOS, Chrome Android and desktop. Zero overflow, broken labels, covered primary actions, inaccessible keyboard focus, or broken image fallbacks.
4. All seven existing QA accounts, all four permission combinations, fresh and returning sessions, back/forward, account switch, duplicate taps, loss/reconnect, request failures, two-session synchronization, private interactions and blocked-user boundaries; verify durable database state and no duplicate writes or cross-account data.
5. Sustained isolated load: start at current 6/12/24/32 concurrent requests, widen only after passing. Read p95 <=1s, max <=2s (existing gate); add write p95, error rate, queue and saturation measurements and a monitored soak. No production traffic.
6. Human reviews: recruit professional UX/engineering/accessibility reviewers and everyday/hobbyist testers for unmoderated tasks. Require every critical task to pass, no severe usability problems, documented fixes and retest, explicit sign-off. Do not claim universal satisfaction.
7. Separate owner release authorization for trusted invite-only beta; staging remains private until signed off. Production schema/env and migration plan must be certified separately, because community server explicitly requires isolated staging. No Square or operational changes. Keep rollback/canary and monitoring gate.

- Full follow-up client/social regression sweep: 41/41 suites and 289/289 tests passed.
