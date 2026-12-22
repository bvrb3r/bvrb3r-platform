# BVRB3R social experience and release map

This is the design contract for the existing 22 phases in [social-first staging](social-first-staging.md). A route, account or component alone does not certify a working feature.

## First session

1. Open signup or login. Present one User Account, no role picker and only configured sign-in methods. Keep input labels visible. Prevent duplicate requests. Recover from network failures without losing input.
2. Confirm email on the same protected staging origin. Complete contact verification under the existing policy. On ordinary login land on Home. Keep a safe explicit return path for requested destinations. Do not let professional eligibility redirect ordinary login.
3. On Home show real stories and posts. If empty, offer interest selection, discovery and a first post. Distinguish an empty result from an inaccessible account. Never populate public feeds with fixture content.
4. Return to the same five tabs after account approval. Profile → Settings → Professional Access holds two independent applications. Pending or rejected requests grant no dashboard. Recheck approval server-side on every protected entry.

| Identity | Home shortcuts | Direct professional access |
| --- | --- | --- |
| User | None | Neither |
| User and barber | Blue barber badge | Professional only |
| User and owner | Gold shop badge | Business only |
| Both approvals | Both badges | Both dashboards |

## Source of truth and boundaries

| Surface | Current implementation | Acceptance checks |
| --- | --- | --- |
| Identity | components/auth, lib/auth, lib/onboarding | Verify, recover, resend limits, return path, logout on shared device |
| Home | dashboard/client page → ClientCommunity → community API → user_social_v3 | Fresh feed, distinct pages, revoked access clears visible data, no stale response after navigation |
| Discover | Scoped search, topics, nearby and trending | Search people and posts, clear filters, respect blocks, no location assumption |
| Create | Caption, draft, photo editing, MP4 and story | Retry after interruption, valid upload, cancellation, delete file and post, 24-hour expiry |
| Clips | Vertical playback and engagement | Test playback, controls, captions, poor network and expiring signed links on real phones |
| Inbox and alerts | Private signals, polling, mutual message settings | Two authenticated sessions, offline reconnect, read receipts, no cross-account delivery |
| Profile | Bio, saved posts, followers, access applications, creator metrics | Public and private views, approval expiry, report and appeal, private metrics |
| Services | Booking and test store links | Isolated fixtures only, no Square or production side effects |
| Live | Local camera rehearsal | Broadcast, viewer controls and moderation remain open |
| Operations | Protected preview, isolated database | Verify sender, monitoring, analytics privacy, restore and rollback before public release |

## Implementation rules

Normalize URL input before rendering. Keep view selection independent from database scope. Use typed payloads, a server-derived actor, private media and server-side authorization. Avoid persisting secrets or raw verification codes. Separate view components from network and storage adapters. Keep user content intact on transient errors. Test denied access separately from network loss.

## Evidence required

Run the six rollback-only SQL suites listed in the phase document. Run auth, social, role and navigation unit tests, lint, type checks and a preview build against the same commit. On the protected branch URL use a separate browser session per test identity. Record confirmation, phone verification, common Home, badge count, direct-route denials, post visibility, reactions, message consent, block, logout and recovery. Revoke each approval and repeat. Record device, commit, environment, timestamp and result without credentials. A failed prerequisite leaves downstream checks open. Never mark a mocked delivery as a real message.
