# Department A · Phase 01 · Signup and login

## Execution record · 28 December 2026 UTC

**Certification remains open.** The candidate containing this file is identified by its Git commit. The initial implementation 6329ca7d53c46d9a2aa95b40b33839e45337f4e8 follows 3ca8c542f87bf573fbc892377ddb7187981ffc03 on staging/client-first-20261221. Use the exact deployed commit, database migration and dated run evidence together. A navigation timing score or a user with a pre-existing session cannot certify registration.

The scope is the one User Account journey defined by docs/social-experience-map.md, docs/social-first-staging.md and docs/HOME-DESIGN-STANDARD.md. Keep existing sessions open. Never place credentials, callback URLs, phone numbers, session cookies, OTPs or birth dates in evidence.

## Completed in this candidate series

* Fixed safe failure and redirect handling, unconfirmed-email continuation, interrupted contact entry, phone verification and disabled-account routing. Account approval takes precedence over explicit return paths.
* Hosted health requires a provider identity even if a local demo selection remains. Sign-out clears private viewer data and scoped age receipts and distinguishes uncertain server revocation from success.
* Applied the isolated staging companion scripts/staging/identity01/phone.sql through migration 20261228021625. The application calls the new service-only transaction only on the exact preview branch and staging project. Do not replay the migration or include it in a production rollout.
* A bounded attempt precedes a provider check. Completion rechecks subject, current number, latest challenge, expiry and consumption while holding the profile and challenge locks. It commits the challenge and profile change together.
* 218 passing tests in 24 focused suites, scoped TypeScript and lint clean. Earlier independent evidence includes 186 passing tests in 19 additional suites on the parent. Some suites were subsequently rerun. Do not sum the totals.
* Three rollback-only database checks passed. supabase/tests/signup_age_receipt.sql covers the age boundary, missing contacts, receipt reuse and access after refresh. supabase/tests/identity01_contact.sql covers privileges, attempt bounds, expiry, replacement, number change, atomic consumption and replay. supabase/tests/identity01_approvals.sql covers sixteen combinations of department approvals and states plus expiration. These fixtures send no email or SMS.
* The browser component checks compiled the actual forms and styles. Chromium, Firefox and WebKit each exercised five states at six viewport and text settings. All 90 cases passed. Router and delivery adapters were test fixtures. This does not establish real delivery, physical device behavior or a hosted login.

## Verification follow-up

* The server no longer upgrades incomplete registration to active through the default platform overlay. A returned provider error disqualifies stale user data. The registration and onboarding log paths no longer emit contact records, database rows or raw provider failures. Removed the queries used only to populate those logs.
* A new interrupted-registration test first exposed a missing signup trigger in the test fixture. A rollback query confirmed that staging stores the unconfirmed phone and name on the one client profile. The corrected fixture exercises the actual send, verification, provisioning and return logic with a simulated SMS transport and confirms exactly one client and no additional privileges. All 30 provisioning cases passed and scoped type and lint checks are clean.
* supabase/tests/identity01_signup_lifecycle.sql passed the full transaction from signup through the restricted phone routine and age receipt to repeat access. Provider decisions and the activation write are synthetic. Only the server role can execute the four checked private routines among the three application database roles.
* Read the final machine report for non-overlapping test counts. The previous parent results remain valid only for unchanged paths and dependencies.

## Candidate correction

The initial preview did not pass its build. Local reproduction with the generated Next.js route declarations identified TS2590 at the login redirect. This correction follows 6fcc1d3afc41d161039b1db145069d84f538a5bb. It uses two typed, fixed-origin router calls with the same server-validated return destination. The generated route check, lint and all 37 focused entry and routing tests passed. Future type checks must include .next/types/link.d.ts alongside next-env.d.ts as specified in tsconfig.typecheck.json.

## Touch target correction

The first geometry run checked control heights but missed link width. A contrast and width audit found the signup login link at 42.1 pixels on Chromium and Firefox. The final change after 5018c7c5e57fe8130724584f621b5e4b6577dd39 reserves a minimum width and covers it with a regression test. On the corrected source the 90 browser checks pass including dimensions, input labels and font size, normal text contrast, reduced motion, visible keyboard focus, long names and enlarged text. The smallest interactive width was 48 pixels and smallest height was 44 pixels. Input text was at least 16 pixels. The 17 final entry tests replace the prior 16 in the 269-test run. Count 270 distinct tests across the 29 focused suites. Generated route type and lint checks passed again.

## Private delivery and error handling follow-up

After f1db11ba41c19c566c59bcd16c4272c1b7504ded the MSI ran a dedicated local sandbox with one non-deliverable inbox and one fictional SMS recipient per context. The harness lives in the QA workspace at work/identity01/provider-lab.cjs, outside the app bundle. It accepts no runtime credentials, has no listening port and intercepts all browser requests. It uses the actual forms, Supabase browser SDK, onboarding client, logout control and Twilio Verify request adapter. The identity provider, authorization of test views, mail delivery, phone delivery and account records are local test doubles. No code, link, cookie, personal account data or real provider credential belongs in evidence.

* An initial harness attempted the same exchange twice because the SDK observed a callback still containing a code. The harness now models server consumption before mounting the browser UI. The app's public fallback and recovery guard also forward query callbacks before starting the browser client. A provider read error no longer permits a stale session to advance. Provider diagnostics and callback codes are excluded from client logs and provider failures use fixed redirects.
* Removed onboarding request and response body logs. A real React Query mutation test verifies the intended request and response still work without a contact information log.
* The Chromium sandbox passed 21 checks including underage rejection, interrupted signup, login before confirmation, single-use mail exchange, wrong SMS, refresh, one-time acceptance, return, logout, protected history, password recovery, old and new sign-in and rejection of reused links. Re-run only affected checks after any source change. Use the exact final ledger for other engines.
* Full repository type checking passed locally with a 3310 MiB Node heap after a 2350 MiB run exhausted its heap. The preview command's 32 test files passed 411 cases locally. The final scoped type check, lint and 24 privacy and recovery tests are clean. The two refreshed recovery suites replace their earlier results. These are local outcomes. A Vercel failure must not be marked resolved until a protected deployment succeeds.

## Next.js build verification

The deployment log for f1db11ba identified a second, independent build check on app/post-auth/page.tsx. The default argument allowed undefined in the page component's first parameter. Next's production build requires the props object even when searchParams is absent. The corrected entry point requires the object, callers in tests pass an empty object where appropriate, and a type-level regression test checks that the props parameter cannot become optional. This supersedes edd76d40 for the protected retest. Vercel success and hosted proof are still required.

The offline 21-case run passed on Chromium, Firefox and WebKit with independent disposable accounts. A WebKit interception difference required checking the presence of the test cookie inside the sandbox document. No real session is inspected by the sandbox. Do not count these as hosted deliveries.

## Staging SQL regression fixtures

The six required rollback suites were run against the isolated staging database. The creator and store tests passed unchanged. Three older fixtures tried to use social features before satisfying the current age gate. Another expected visibility signals from accounts without eligibility. The eligibility checks correctly remained in force. Each affected test now creates disposable identities through the real database registration trigger, private phone transaction and age receipt. Email and SMS approval are test inputs. A second failure came from counting a pre-existing clip. The revised assertion requires exactly one extra clip, checks the new clip ID once and preserves the original clip IDs.

Run each of tests/client-community.sql, tests/member-experience.sql, tests/social-first.sql and tests/social-signals.sql in its own transaction on isolated staging. After BEGIN, prepend supabase/tests/identity01_adult_fixture.sql to the chosen test in the same connection, then ROLLBACK. The helper belongs to pg_temp only. Never install it as a migration. The tests/creator-insights.sql and tests/client-store.sql transactions need no helper. All six checks passed after fixture corrections. The before and after counts still showed seven users, seven profiles, seven completed age checks, seven phone challenges and no shop or barber rows.

## How to resume without duplicating work

Read the MSI QA Lab Reports/Identity-01 record for the immutable candidate, hosted result, evidence index and remaining gates. Check for intervening changes to the areas above before reusing evidence. Keep browser sessions in the existing QA7 process. Confirm deployment proof and user identity before testing. Changes to providers, eligibility, guards or cookie policy invalidate the affected evidence.

* Verify protected deployment, seven existing client identities, private session responses, signed-in entry routing and denial of unapproved departments against the final SHA. Record failures separately from application redirects.
* Require a dedicated disposable staging identity with an authorized inbox and SMS endpoint before attempting fresh signup. Verify unique handle, email confirmation, rejection and replacement of stale links, phone delivery and wrong, expired and accepted code, return after interruption, verified eligibility, first Home, returning login, recovery, logout and protected history after logout. Preserve the seven active QA sessions.
* Verify approved professional combinations end to end on protected staging and verify denial after rejection, suspension, expiration or revocation. Database and guard tests are supporting evidence only.
* Retain the distinction between desktop browser automation, native-device accessibility evidence and real provider evidence. Do not advance Phase 02 while any required gate lacks evidence.
