# BVRB3R.APP social-first staging

Everyone signs in with one User Account. Home is social. Barber and Shop Owner approvals are independent. Show each approved badge on Home and link it to its own dashboard. Manage applications under Profile → Settings → Professional Access. Only use client as a service relationship in visible copy. Preserve existing client identifiers and routes for compatibility.

## Release gates

Every row is open until tested end to end on isolated hosting. Use synthetic identities and sandbox services only. Never use production Square, customers, messages or funds. A fixture pass does not certify hosted behavior.

| Phase | Current scope | Required evidence before closing |
|---|---|---|
|1 Identity|Shared Home and approval routing|Fresh sign-up, recovery, pending, rejected and revoked access for all four combinations|
|2 Navigation|Home, Discover, Create, Clips, Profile|Keyboard, mobile back and deep links|
|3 Profiles|Bio, followers, badges|Two-account persistence and visibility|
|4 Publishing|Text draft and media preview|Upload retry, deletion and storage cleanup|
|5 Feed|Automatic ranked pagination with retry and deduplication|Continuous loading without repeats during concurrent edits|
|6 Interactions|Likes, saves, comments and quotes|Concurrent updates and original removal|
|7 Stories|Playback controls and expiry rules|Expiry across sessions and media access|
|8 Messaging|Private change signals with fallback polling|Realtime delivery, reconnect and blocked senders|
|9 Notifications|Private change signals with fallback polling|Realtime delivery, read state and deduplication|
|10 Clips|Vertical player and audio controls|Playback on iOS and Android under slow connections|
|11 Recommendations|Interest and interaction ranking|Cold start, reset and ranking quality|
|12 Discovery|Scoped search|Privacy, empty results and pagination|
|13 Conversations|Trending and comments|Thread navigation and abuse resistance|
|14 Communities|Public topic memberships|Group permissions, management and moderation|
|15 Live|Private device rehearsal only|Isolated broadcast, viewer moderation and termination|
|16 Creator Studio|All-time totals, 7-day and 30-day post comparisons, top posts|Cross-account isolation and accurate reporting over time|
|17 Safety|Reports, blocks and moderator review|Hosted role checks, media removal and appeal workflow|
|18 Booking|Handoff|Synthetic availability through confirmation and cancellation|
|19 Commerce|Test checkout|Sandbox order, fulfillment and reversal|
|20 Quality|Keyboard skip link, motion preferences and narrow viewport checks|Real devices, accessibility and load tests|
|21 Beta|Local fixtures|Free isolated deployment, private access and rollback drill|
|22 Certification|Open|All gates passed with reproducible evidence and separate launch authorization|

## Regression checks

Run tests/creator-insights.sql, tests/client-community.sql, tests/member-experience.sql, tests/social-first.sql, tests/social-signals.sql and tests/client-store.sql inside rollback-only transactions on isolated staging. Run the client, authentication and onboarding Vitest suites, ESLint on changed sources and TypeScript with tsconfig.typecheck.json. Test User Account alone, Barber, Shop Owner and both approvals. Confirm zero, one, one and two shortcuts respectively. Verify direct dashboard access independently from badge visibility.
