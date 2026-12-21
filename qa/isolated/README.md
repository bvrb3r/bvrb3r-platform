# Offline operational checks

Run `npm ci --ignore-scripts && npm test` from this folder with Node 22 or 24.
The runner uses disposable in-memory PostgreSQL databases and synthetic fixtures.
It imports the repository's booking SQL and the applied wallet repair. No hosted
database URL, credentials, network API or payment processor is used by the tests.

The minimal booking fixture checks slot conflicts, confirmation, cents, rescheduling,
stale cancellation, cancellation and slot reuse. A local snapshot is restored into a fresh instance and checked for row equality, slot conflicts and new writes. The wallet fixture checks client
and method ownership and denied direct payment reference writes. It does not
simulate a complete Supabase instance, concurrent traffic or a card charge.

The files under supabase/recovery describe one-time repairs already applied.
Do not replay them against a linked project.
