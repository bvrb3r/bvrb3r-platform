# Department A · Phase 01 · Signup and login

## Execution record · 28 December 2026 UTC

**Certification remains open.** The candidate containing this file is identified by its Git commit. Its parent is 3ca8c542f87bf573fbc892377ddb7187981ffc03 on staging/client-first-20261221. Use the exact deployed commit, database migration and dated run evidence together. A navigation timing score or a user with a pre-existing session cannot certify registration.

The scope is the one User Account journey defined by docs/social-experience-map.md, docs/social-first-staging.md and docs/HOME-DESIGN-STANDARD.md. Keep existing sessions open. Never place credentials, callback URLs, phone numbers, session cookies, OTPs or birth dates in evidence.

## Completed on this source

* Fixed safe failure and redirect handling, unconfirmed-email continuation, interrupted contact entry, phone verification and disabled-account routing. Account approval takes precedence over explicit return paths.
* Hosted health requires a provider identity even if a local demo selection remains. Sign-out clears private viewer data and scoped age receipts and distinguishes uncertain server revocation from success.
* Applied the isolated staging companion scripts/staging/identity01/phone.sql through migration 20261228021625. The application calls the new service-only transaction only on the exact preview branch and staging project. Do not replay the migration or include it in a production rollout.
* A bounded attempt precedes a provider check. Completion rechecks subject, current number, latest challenge, expiry and consumption while holding the profile and challenge locks. It commits the challenge and profile change together.
* 218 passing tests in 24 focused suites, scoped TypeScript and lint clean. Earlier independent evidence includes 186 passing tests in 19 additional suites on the parent. Some suites were subsequently rerun. Do not sum the totals.
* Three rollback-only database checks passed. supabase/tests/signup_age_receipt.sql covers the age boundary, missing contacts, receipt reuse and access after refresh. supabase/tests/identity01_contact.sql covers privileges, attempt bounds, expiry, replacement, number change, atomic consumption and replay. supabase/tests/identity01_approvals.sql covers sixteen combinations of department approvals and states plus expiration. These fixtures send no email or SMS.
* The browser component checks compiled the actual forms and styles. Chromium, Firefox and WebKit each exercised five states at six viewport and text settings. All 90 cases passed. Router and delivery adapters were test fixtures. This does not establish real delivery, physical device behavior or a hosted login.

## How to resume without duplicating work

Read the MSI QA Lab Reports/Identity-01 record for the immutable candidate, hosted result, evidence index and remaining gates. Check for intervening changes to the areas above before reusing evidence. Keep browser sessions in the existing QA7 process. Confirm deployment proof and user identity before testing. Changes to providers, eligibility, guards or cookie policy invalidate the affected evidence.

* Verify protected deployment, seven existing client identities, private session responses, signed-in entry routing and denial of unapproved departments against the final SHA. Record failures separately from application redirects.
* Require a dedicated disposable staging identity with an authorized inbox and SMS endpoint before attempting fresh signup. Verify unique handle, email confirmation, rejection and replacement of stale links, phone delivery and wrong, expired and accepted code, return after interruption, verified eligibility, first Home, returning login, recovery, logout and protected history after logout. Preserve the seven active QA sessions.
* Verify approved professional combinations end to end on protected staging and verify denial after rejection, suspension, expiration or revocation. Database and guard tests are supporting evidence only.
* Retain the distinction between desktop browser automation, native-device accessibility evidence and real provider evidence. Do not advance Phase 02 while any required gate lacks evidence.
