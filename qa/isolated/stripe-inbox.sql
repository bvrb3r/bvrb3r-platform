-- Requires qa/isolated/reconciliation.sql. Staging only.
create table qa_finance.stripe_inbox (
 event_id text primary key check(event_id like 'evt#_%' escape '#'),
 kind text not null, source_id text not null,
 amount bigint, currency text, occurred_at timestamptz not null,
 received_at timestamptz not null default now()
);
alter table qa_finance.stripe_inbox enable row level security;
revoke all on qa_finance.stripe_inbox from public, anon, authenticated;
grant select,insert on qa_finance.stripe_inbox to service_role;
create index stripe_inbox_source on qa_finance.stripe_inbox(kind,source_id);

create function public.qa_webhook_key() returns text language sql stable security definer
set search_path='' as $$
  select decrypted_secret from vault.decrypted_secrets where name='qa_stripe_webhook_v25'
$$;
revoke all on function public.qa_webhook_key() from public,anon,authenticated;
grant execute on function public.qa_webhook_key() to service_role;

create function public.qa_store_event(eid text,kind text,source text,cents bigint,ccy text,created_sec bigint)
returns void language sql security invoker set search_path='' as $$
  insert into qa_finance.stripe_inbox(event_id,kind,source_id,amount,currency,occurred_at)
  values(eid,kind,source,cents,ccy,to_timestamp(created_sec))
  on conflict(event_id) do nothing
$$;
revoke all on function public.qa_store_event(text,text,text,bigint,text,bigint) from public,anon,authenticated;
grant execute on function public.qa_store_event(text,text,text,bigint,text,bigint) to service_role;

-- Re-evaluate all references including prior dates on each read.
create view qa_finance.stripe_checks with (security_invoker=true) as
with provider as (
 select kind,source_id, count(*) n,min(amount) cents,min(currency) ccy
 from qa_finance.stripe_inbox where kind in ('payment_intent.succeeded','transfer.created')
 group by kind,source_id
), ledger as (
 select 'payment_intent.succeeded' kind,provider_payment_intent_id source_id,
  round(amount*100)::bigint cents,lower(currency) ccy
 from public.payments where provider::text='stripe' and payment_type::text='booking'
 and payment_status::text in ('captured','partially_refunded','refunded','paid','succeeded')
 union all
 select 'transfer.created',e.processor_transfer_id,round(e.net_transfer_amount*100)::bigint,lower(e.currency)
 from public.payout_executions e join public.payments p on p.id=e.payment_id
 where e.execution_type='transfer' and e.execution_status='executed'
 and p.provider::text='stripe' and p.payment_type::text='booking'
), counts as (
 select *,count(*) over(partition by kind,source_id) n from ledger
)
select coalesce(p.kind,l.kind) kind,coalesce(p.source_id,l.source_id) source_id,
 case when p.n is null then 'missing_stripe_event' when l.n is null then 'missing_app_record'
 when p.n<>1 or l.n<>1 then 'duplicate_reference'
 when p.cents is null or p.cents<=0 or p.cents is distinct from l.cents
   or p.ccy is distinct from 'usd' or l.ccy is distinct from 'usd' then 'amount_or_currency'
 else 'matched' end as result
from provider p full join counts l using(kind,source_id)
union all
select kind,source_id,'review_event' from qa_finance.stripe_inbox
where kind not in ('customer.created','payment_intent.succeeded','transfer.created','payout.paid');

grant select on qa_finance.stripe_checks to service_role;
create function public.qa_stripe_report() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('matched',count(*) filter(where result='matched'),
   'exceptions',count(*) filter(where result<>'matched'),
   'issues',coalesce(jsonb_agg(to_jsonb(c)) filter(where result<>'matched'),'[]'::jsonb),
   'lastReceived',(select max(received_at) from qa_finance.stripe_inbox where kind<>'customer.created'))
 from qa_finance.stripe_checks c
$$;
revoke all on function public.qa_stripe_report() from public,anon,authenticated;
grant execute on function public.qa_stripe_report() to service_role;

create table qa_finance.stripe_run (
 business_day date primary key, checked_at timestamptz not null, report jsonb not null
);
alter table qa_finance.stripe_run enable row level security;
revoke all on qa_finance.stripe_run from public,anon,authenticated;
create function qa_finance.close_with_stripe() returns void language plpgsql security invoker set search_path='' as $$
begin
 perform qa_finance.close_books();
 insert into qa_finance.stripe_run values ((now() at time zone 'America/New_York')::date-1,clock_timestamp(), public.qa_stripe_report())
 on conflict(business_day) do update set checked_at=excluded.checked_at,report=excluded.report;
end $$;
revoke all on function qa_finance.close_with_stripe() from public,anon,authenticated;
select qa_finance.close_with_stripe();
