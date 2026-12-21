-- BVRB3R Financial Accountability Policy v2.6. USD cents. Simulation only.
create function qa_finance.refund_party(reason text, relationship text)
returns text language sql immutable strict set search_path='' as $$
 select case
 when reason in ('app_error','duplicate_charge') then 'platform'
 when reason in ('client_change','client_no_show') then 'cancellation_review'
 when reason='shop_closed' then 'shop'
 when reason in ('service_failure','barber_cancel','barber_no_show','quality')
   then case when relationship in ('independent','booth','autobooth') then 'barber'
             when relationship in ('employee','owner') then 'shop' else 'investigate' end
 else 'investigate' end
$$;
-- Round once on cumulative gross. Never recover more than the net retained processor fee.
create function qa_finance.fee_share(cost bigint,gross bigint,returned bigint)
returns bigint language sql immutable strict set search_path='' as $$
 select case when gross>0 and cost between 0 and gross and returned between 0 and gross
 then round(cost::numeric*returned/gross)::bigint end
$$;

create table qa_finance.refund_cases (
 charge text primary key check(length(trim(charge))>0),
 relationship text not null, reason text not null,
 service bigint not null check(service between 1 and 99999999),
 tip bigint not null check(tip between 0 and 99999999),
 booking_fee bigint not null check(booking_fee between 0 and 99999999),
 processor_cost bigint not null check(processor_cost between 0 and service+tip+booking_fee),
 transferred bigint not null check(transferred between 0 and service+tip),
 agreement_ref text, opened_at timestamptz not null default clock_timestamp()
);
create table qa_finance.refund_events (
 seq bigint generated always as identity primary key, ref text unique not null check(trim(ref)<>''),
 charge text not null references qa_finance.refund_cases, kind text not null,
 service bigint not null, tip bigint not null, fee bigint not null,
 actor text not null check(trim(actor)<>''), evidence text not null check(trim(evidence)<>''),
 at_time timestamptz not null default clock_timestamp()
);
create index on qa_finance.refund_events(charge,seq);
alter table qa_finance.refund_cases enable row level security;
alter table qa_finance.refund_events enable row level security;
revoke all on qa_finance.refund_cases,qa_finance.refund_events from public,anon,authenticated,service_role;

create view qa_finance.refund_position with (security_invoker=true) as
with totals as (
 select c.*,qa_finance.refund_party(reason,relationship) party,
 coalesce(sum(e.service) filter(where kind='refund'),0)::bigint rs,
 coalesce(sum(e.tip) filter(where kind='refund'),0)::bigint rt,
 coalesce(sum(e.fee) filter(where kind='refund'),0)::bigint rf,
 coalesce(sum(e.fee) filter(where kind='fee_credit'),0)::bigint credits,
 coalesce(sum(e.service) filter(where kind='reversal'),0)::bigint reversed,
 coalesce(sum(e.service) filter(where kind='service_recovery'),0)::bigint recovered,
 coalesce((array_agg(kind order by seq desc) filter(where kind in
 ('approve','deny','appeal','uphold','overturn','dispute','write_off')))[1],'pending') decision
 from qa_finance.refund_cases c left join qa_finance.refund_events e using(charge)
 group by c.charge
), allocation as (
 select *,greatest(0,transferred-reversed-(service+tip-rs-rt)) reversal_due,
 greatest(0,service+tip-rs-rt-(transferred-reversed)) earnings_unpaid,
 processor_cost-credits cost,
 case when decision='write_off' then least(costs.recovered,costs.processor_cost-costs.credits) when rs>0 and party in ('barber','shop') and nullif(trim(agreement_ref),'') is not null
 and decision in ('approve','uphold') then
 qa_finance.fee_share(processor_cost-credits,service+tip+booking_fee,rs+rt+rf)
 else 0 end assigned from totals costs
)
select *,greatest(0,assigned-recovered) recoverable,
 greatest(0,recovered-assigned) credit_due,
 cost-recovered+greatest(0,recovered-assigned) platform_fee_exposure,
 (decision in ('pending','appeal','dispute') or reversal_due>0 or recovered>assigned) review_hold
from allocation;

-- Only the staging database operator can append events. No payment or payroll code.
create function qa_finance.record_refund_event(p_charge text,p_ref text,p_kind text,
 s bigint,t bigint,f bigint,who text,proof text)
returns void language plpgsql security invoker set search_path='' as $$
declare
 v qa_finance.refund_position%rowtype;
 prior qa_finance.refund_events%rowtype;
begin
 perform 1 from qa_finance.refund_cases where charge=p_charge for update;
 if not found then raise exception 'unknown charge'; end if;
 select * into prior from qa_finance.refund_events where ref=p_ref;
 if found then
   if row(prior.charge,prior.kind,prior.service,prior.tip,prior.fee,prior.actor,prior.evidence)
      is distinct from row(p_charge,p_kind,s,t,f,who,proof) then raise exception 'event conflict'; end if;
   return;
 end if;
 select * into strict v from qa_finance.refund_position where charge=p_charge;
 if s<0 or t<0 or f<0 or s>999999999 or t>999999999 or f>999999999
 or nullif(trim(who),'') is null or nullif(trim(proof),'') is null then raise exception 'invalid evidence or amount'; end if;
 case p_kind
 when 'refund' then
   if v.decision<>'pending' then raise exception 'reopen for review before additional refunds'; end if;
   if s+t+f=0 or s+v.rs>v.service or t+v.rt>v.tip or f+v.rf>v.booking_fee then raise exception 'refund exceeds components'; end if;
 when 'reversal' then
   if s<=0 or t+f<>0 or s>v.reversal_due then raise exception 'excess reversal'; end if;
 when 'fee_credit' then
   if s+t<>0 or f<=0 or f>v.cost then raise exception 'excess fee credit'; end if;
 when 'service_recovery' then
   if s<=0 or t+f<>0 or s>v.recoverable or v.review_hold then raise exception 'recovery blocked'; end if;
 when 'approve','deny','appeal','uphold','overturn','dispute','write_off' then
   if p_kind in ('approve','deny','uphold','overturn','write_off') and who not like 'reviewer:%' then raise exception 'human reviewer required'; end if;
   if s+t+f<>0 then raise exception 'decision cannot move money'; end if;
   if p_kind in ('approve','deny') and (v.decision<>'pending' or v.rs+v.rt+v.rf=0)
     then raise exception 'decision not permitted'; end if;
   if p_kind='approve' and v.party in ('investigate','cancellation_review') then raise exception 'unresolved responsibility'; end if;
   if p_kind='appeal' and v.decision not in ('approve','deny') then raise exception 'appeal not permitted'; end if;
   if p_kind in ('uphold','overturn') and (v.decision<>'appeal' or exists(
      select 1 from qa_finance.refund_events where charge=p_charge and actor=who and kind in ('appeal','approve','deny')))
      then raise exception 'independent appeal review required'; end if;
   if p_kind='uphold' and not exists(select 1 from qa_finance.refund_events where charge=p_charge and kind='approve')
     then raise exception 'no liability to uphold'; end if;
   if p_kind='write_off' and v.recoverable<=0 then raise exception 'nothing to write off'; end if;
 else raise exception 'unsupported event';
 end case;
 insert into qa_finance.refund_events(ref,charge,kind,service,tip,fee,actor,evidence)
 values(p_ref,p_charge,p_kind,s,t,f,who,proof);
end $$;
revoke all on function qa_finance.record_refund_event(text,text,text,bigint,bigint,bigint,text,text),
 qa_finance.refund_party(text,text),qa_finance.fee_share(bigint,bigint,bigint) from public,anon,authenticated,service_role;
revoke all on qa_finance.refund_position from public,anon,authenticated,service_role;
