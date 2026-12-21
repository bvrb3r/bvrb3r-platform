set local lock_timeout='350ms';
set local statement_timeout='3s';
lock table public.pos_payment_requests in access exclusive mode nowait;
lock table public.messages in share mode nowait;
alter table public.pos_payment_requests add column paid_at timestamptz null;
create index messages_metadata_kind_idx on public.messages ((metadata->>'kind')) where metadata ? 'kind';
create index messages_pos_payment_request_idx on public.messages ((metadata->>'paymentRequestId')) where metadata->>'kind' = 'pos_payment_request';
notify pgrst, 'reload schema';
