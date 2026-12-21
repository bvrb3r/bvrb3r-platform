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

The replay uses minimal auth/storage stand-ins, PostGIS and an empty database.
The staging adapter substitutes a synthetic admin, retains backup table DDL
without executing a one-time 27-profile repair, aligns enum and reference
comparisons and supplies missing baseline columns. Never link this temporary
copy to any existing project or promote its migration history.
The CI rehearsal runs on a fresh runner, with local Supabase, synthetic Auth
users and no application secrets. The database disappears after each run.
