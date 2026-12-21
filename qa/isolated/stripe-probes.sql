-- Separate operator-verified, fully refunded sandbox checkout probes from bookings.
-- No automated acknowledgements, no deletion or rewriting of source evidence.
create table qa_finance.refunded_probes(
 intent text primary key, charge text unique not null, refund text unique not null,
 debit_tx text unique not null, credit_tx text unique not null,
 cents bigint not null check(cents>0), fee bigint not null check(fee>=0),
 recorded_at timestamptz not null default now(), check(debit_tx<>credit_tx)
);
alter table qa_finance.refunded_probes enable row level security;
revoke all on qa_finance.refunded_probes from public,anon,authenticated,service_role;
grant select on qa_finance.refunded_probes to service_role;

create view qa_finance.confirmed_probes with (security_invoker=true) as
select p.* from qa_finance.refunded_probes p where
 (select count(*) from qa_finance.stripe_inbox i where i.source_id=p.intent
   and kind='payment_intent.succeeded' and amount=p.cents and currency='usd')=1
 and (select count(*) from qa_finance.stripe_inbox i where i.source_id=p.charge
   and kind='charge.refunded' and amount=p.cents and currency='usd')=1
 and (select count(*) from qa_finance.stripe_inbox i where i.source_id=p.charge and kind='charge.refunded')=1
 and not exists(select from public.payments a where a.provider_payment_intent_id=p.intent)
 and not exists(select from public.payment_routing_records r where r.processor_charge_id=p.charge);
grant select on qa_finance.confirmed_probes to service_role;

create or replace function public.qa_stripe_report() returns jsonb language sql stable security invoker set search_path='' as $$
 with probes as materialized (select * from qa_finance.confirmed_probes),
 checks as (
   select c.* from qa_finance.stripe_checks c where not exists (
     select from probes p where
      (c.kind='payment_intent.succeeded' and c.result='missing_app_record' and c.source_id=p.intent)
      or (c.kind='charge.refunded' and c.result='review_event' and c.source_id=p.charge)
   )
   union all select i.kind,i.source_id,'bank_payout_unverified'
     from qa_finance.stripe_inbox i where i.kind='payout.paid'
 )
 select jsonb_build_object('matched',count(*) filter(where result='matched'),
   'exceptions',count(*) filter(where result<>'matched'),
   'issues',coalesce(jsonb_agg(to_jsonb(c)) filter(where result<>'matched'),'[]'::jsonb),
   'refundedTestCheckouts',(select count(*) from probes),
   'testFeesCents',(select coalesce(sum(fee),0) from probes),
   'lastReceived',(select max(received_at) from qa_finance.stripe_inbox where kind<>'customer.created'))
 from checks c
$$;
