-- Identity readiness is an internal certification metric, not a user-facing RPC.
-- Prevent public/API callers from running privileged aggregate queries while preserving
-- service-role and database-operator access for deployment checks.
revoke execute on function public.bvrb3r_v1_identity_readiness_snapshot() from public, anon, authenticated;
grant execute on function public.bvrb3r_v1_identity_readiness_snapshot() to service_role;
