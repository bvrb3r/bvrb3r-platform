-- Staging only. Read the app ledger, never release money or call processors.
create schema qa_finance;
revoke all on schema qa_finance from public, anon, authenticated;
create table qa_finance.daily (
  business_day date primary key,
  checked_at timestamptz not null,
  payments integer not null,
  gross_cents bigint not null,
  exceptions jsonb not null,
  status text not null check(status in ('no_activity','review','balanced'))
);
alter table qa_finance.daily enable row level security;
revoke all on qa_finance.daily from public,anon,authenticated;
grant usage on schema qa_finance to service_role;
grant select on qa_finance.daily to service_role;

create function qa_finance.close_books(
  through_day date default (now() at time zone 'America/New_York')::date - 1
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  if through_day is null or through_day > (now() at time zone 'America/New_York')::date then
    raise exception 'invalid close date';
  end if;
  perform pg_advisory_xact_lock(24021221);
  -- Recheck prior captures so late reversals and corrections affect the original day.
  with captures as (
    select p.id, (coalesce(p.paid_at,p.created_at) at time zone 'America/New_York')::date as d,
      p.amount, p.currency,p.payment_status::text as state, p.provider_payment_intent_id as intent,
      count(*) over(partition by p.provider_payment_intent_id) as uses
    from public.payments p where p.provider::text='stripe' and p.payment_type::text='booking'
      and (p.payment_status::text in ('captured','partially_refunded','refunded','paid','succeeded')
           or p.paid_at is not null)
  ), routed as (
    select r.*,count(*) over(partition by payment_id) as routes,
      count(*) over(partition by processor_balance_transaction_id) as refs,
      count(*) over(partition by processor_charge_id) as charges
    from public.payment_routing_records r
  ), execution as (
    select x.payment_id,sum(x.net_transfer_amount) filter(where x.execution_type='transfer'
      and x.execution_status='executed') as sent,
      bool_or(x.execution_type='reversal' or x.execution_status::text in ('failed','blocked')
        or x.reconciliation_status::text='manual_review'
        or (x.execution_status='executed' and (x.processor_transfer_id is null or x.copies<>1
          or x.net_transfer_amount is null or x.net_transfer_amount<>x.amount
          or lower(x.currency)<>'usd' or x.target_subject_type::text<>'barber'
          or x.reconciliation_status::text is distinct from 'settled'))) as bad
    from (select e.*, count(*) over(partition by processor_transfer_id) copies
          from public.payout_executions e) x group by x.payment_id
  ), checks as (
    select c.d,c.id,c.amount,case
      when r.id is null then 'missing_route'
      when r.routes<>1 or c.uses<>1 or r.refs<>1 or r.charges<>1 then 'duplicate_reference'
      when nullif(c.intent,'') is null or nullif(r.processor_balance_transaction_id,'') is null
        or nullif(r.processor_charge_id,'') is null then 'missing_reference'
      when c.state is distinct from 'captured' or r.refunded_amount is distinct from 0
        or e.bad or r.reconciliation_status::text='manual_review'
        or r.money_routing_status::text in ('manual_review','blocked','refunded') then 'payment_exception'
      when lower(c.currency) is distinct from 'usd' or lower(r.currency) is distinct from 'usd'
        or c.amount is null or c.amount<=0 or r.provider_gross_amount is distinct from c.amount
        or r.provider_fee_amount is null or r.provider_fee_amount<=0
        or r.provider_net_amount is distinct from c.amount-r.provider_fee_amount then 'capture_mismatch'
      when r.service_amount is null or r.service_amount<=0 or r.tip_amount is null or r.tip_amount<0
        or r.platform_fee_amount is distinct from round(r.service_amount*0.045,2)+1.59
        or c.amount is distinct from r.service_amount+r.tip_amount+r.platform_fee_amount
        or r.barber_payout_amount is distinct from r.service_amount+r.tip_amount
        or r.shop_split_amount is distinct from 0 then 'allocation_review'
      when r.money_routing_status::text is distinct from 'paid_out'
        or r.reconciliation_status::text is distinct from 'settled' then 'awaiting_settlement'
      when e.sent is distinct from r.barber_payout_amount then 'transfer_mismatch'
      when round(100*(r.platform_fee_amount-r.provider_fee_amount))
        -ceil(r.barber_payout_amount*0.25)-ceil(c.amount*0.5)-18 < 50 then 'estimated_margin'
      else null end as reason
    from captures c left join routed r on r.payment_id=c.id
      left join execution e on e.payment_id=c.id where c.d<=through_day
  ), unique_checks as (
    select d,id,amount,max(reason) reason from checks group by d,id,amount
  ), days as (
    select through_day d union select d from unique_checks
    union select business_day from qa_finance.daily where business_day<=through_day
  )
  insert into qa_finance.daily
    select days.d,statement_timestamp(),count(u.id),coalesce(sum(round(u.amount*100)),0),
      coalesce(jsonb_object_agg(u.id::text,u.reason) filter(where u.reason is not null),'{}'::jsonb),
      case when count(u.id)=0 then 'no_activity' when count(u.reason)>0 then 'review' else 'balanced' end
    from days left join unique_checks u on u.d=days.d group by days.d
  on conflict(business_day) do update set checked_at=excluded.checked_at,
    payments=excluded.payments,gross_cents=excluded.gross_cents,
    exceptions=excluded.exceptions,status=excluded.status;
end $$;
revoke all on function qa_finance.close_books(date) from public,anon,authenticated,service_role;

create function public.qa_finance_report() returns jsonb language sql stable security invoker
set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(d) order by business_day desc),'[]'::jsonb)
 from (select * from qa_finance.daily where status='review'
       or business_day >= (now() at time zone 'America/New_York')::date-31) d
$$;
revoke all on function public.qa_finance_report() from public,anon,authenticated;
grant execute on function public.qa_finance_report() to service_role;
select qa_finance.close_books();
