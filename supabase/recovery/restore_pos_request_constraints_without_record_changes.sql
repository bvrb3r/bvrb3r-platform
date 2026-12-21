-- Add the missing app constraints without rewriting any payment requests.
set local lock_timeout = '350ms';
set local statement_timeout = '3s';
lock table public.pos_payment_requests in access exclusive mode nowait;
alter table public.pos_payment_requests
  drop constraint pos_payment_requests_status_ck;

alter table if exists public.pos_payment_requests
  add constraint pos_payment_requests_status_ck
  check (status in (
    'pending',
    'pending_approval',
    'pending_message_failed',
    'approved',
    'paid',
    'declined',
    'failed',
    'expired',
    'canceled',
    'superseded',
    'canceled_duplicate'
  ));

create unique index pos_payment_requests_one_active_per_sale_idx
  on public.pos_payment_requests (pos_sale_id)
  where status in ('pending', 'pending_approval', 'pending_message_failed');

create index pos_payment_requests_active_context_idx
  on public.pos_payment_requests (barber_id, client_id, amount_cents, updated_at desc)
  where status in ('pending', 'pending_approval', 'pending_message_failed');
