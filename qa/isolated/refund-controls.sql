-- One verified service-only allocation per recovery. Reuse across cases is forbidden.
create table qa_finance.eligible_service (
 source text primary key check(trim(source)<>''),
 charge text not null references qa_finance.refund_cases,
 available bigint not null check(available>0),
 channel text not null check(channel in ('barber','shop')),
 kind text not null check(kind='service'),
 proof text not null check(trim(proof)<>'')
);
alter table qa_finance.eligible_service enable row level security;
revoke all on qa_finance.eligible_service from public,anon,authenticated,service_role;
create unique index one_service_recovery on qa_finance.refund_events(evidence) where kind='service_recovery';
create function qa_finance.guard_recovery() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.kind='service_recovery' and not exists(
   select 1 from qa_finance.eligible_service a join qa_finance.refund_position p using(charge)
   where a.source=new.evidence and a.charge=new.charge and a.available>=new.service
     and a.channel=p.party and a.kind='service' and p.recoverable>=new.service and not p.review_hold
 ) then raise exception 'eligible service allocation required'; end if;
 return new;
end $$;
revoke all on function qa_finance.guard_recovery() from public,anon,authenticated,service_role;
create trigger require_service_allocation before insert on qa_finance.refund_events
 for each row execute function qa_finance.guard_recovery();

-- Stripe charge.refunded contains cumulative cents. Never sum repeated snapshots.
create view qa_finance.refund_review with (security_invoker=true) as
with provider as (
 select source_id charge,max(amount) cents, bool_and(currency='usd' and amount>0) valid
 from qa_finance.stripe_inbox where kind='charge.refunded' group by source_id
)
select coalesce(s.charge,p.charge) charge, s.cents, p.party, p.decision, p.reversal_due, p.recoverable,
 p.credit_due, p.platform_fee_exposure, case
 when a.charge is not null and p.charge is null then 'verified_probe'
 when p.charge is null then 'needs_case'
 when s.valid is not true or s.cents is distinct from p.rs+p.rt+p.rf then 'reconcile'
 when p.credit_due>0 then 'credit_review'
 when p.review_hold then 'hold'
 when p.recoverable>0 then 'recovery_review'
 else 'recorded' end status
from provider s full join qa_finance.refund_position p using(charge)
left join qa_finance.confirmed_probes a on a.charge=s.charge;
revoke all on qa_finance.refund_review from public,anon,authenticated,service_role;
create table qa_finance.refund_run(
 day date primary key, checked_at timestamptz not null, summary jsonb not null
);
alter table qa_finance.refund_run enable row level security;
revoke all on qa_finance.refund_run from public,anon,authenticated,service_role;
grant select on qa_finance.refund_run to service_role;
create function qa_finance.close_with_refunds() returns void language plpgsql security invoker set search_path='' as $$
begin
 perform qa_finance.close_with_stripe();
 insert into qa_finance.refund_run
 select (now() at time zone 'America/New_York')::date-1,clock_timestamp(),
 jsonb_build_object('policy','2.6','simulationOnly',true,
 'verifiedProbes',count(*) filter(where status='verified_probe'),
 'openReviews',count(*) filter(where status not in ('verified_probe','recorded')),
 'unassigned',count(*) filter(where status='needs_case'),
 'creditDueCents',coalesce(sum(credit_due),0),
 'reversalDueCents',coalesce(sum(reversal_due),0),
 'eligibleForReviewCents',coalesce(sum(recoverable) filter(where status='recovery_review'),0),
 'heldCents',coalesce(sum(cents) filter(where status in ('reconcile','needs_case','hold','credit_review')),0))
 from qa_finance.refund_review
 on conflict(day) do update set checked_at=excluded.checked_at,summary=excluded.summary;
end $$;
revoke all on function qa_finance.close_with_refunds() from public,anon,authenticated,service_role;
create function public.qa_refund_report() returns jsonb language sql stable security invoker set search_path='' as $$
 select to_jsonb(r) from qa_finance.refund_run r order by day desc limit 1
$$;
revoke all on function public.qa_refund_report() from public,anon,authenticated;
grant execute on function public.qa_refund_report() to service_role;
select qa_finance.close_with_refunds();
