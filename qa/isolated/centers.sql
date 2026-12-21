-- Staging only. Membership is assigned by a QA operator, never via account metadata.
create table qa_finance.center_access (
 uid uuid primary key, barber_id uuid unique, reviewer boolean not null default false,
 active boolean not null default true, check(barber_id is not null or reviewer)
);
create table qa_finance.case_owner (
 charge text primary key references qa_finance.refund_cases,
 barber_id uuid not null, ticket uuid unique not null default gen_random_uuid()
);
create table qa_finance.case_notes (
 seq bigint generated always as identity primary key, ticket uuid not null references qa_finance.case_owner(ticket),
 author uuid not null, mode text not null, request uuid not null, action text not null,
 body text not null, submitted timestamptz not null default clock_timestamp(),
 unique(author,request)
);
alter table qa_finance.center_access enable row level security;
alter table qa_finance.case_owner enable row level security;
alter table qa_finance.case_notes enable row level security;
revoke all on qa_finance.center_access,qa_finance.case_owner,qa_finance.case_notes from public,anon,authenticated,service_role;

create function qa_finance.center(p_uid uuid,p_mode text,p_ticket uuid,p_action text,p_body text,p_request uuid,p_version text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=p_uid; a qa_finance.center_access%rowtype; review boolean:=p_mode='architect';
 b qa_finance.case_owner%rowtype; prev qa_finance.case_notes%rowtype; v qa_finance.refund_position%rowtype;
 ver text; entries jsonb; payouts jsonb:='[]'; summary jsonb;
begin
 select * into a from qa_finance.center_access where uid=u and active for share;
 if not found or p_mode is null or p_mode not in ('architect','barber')
   or (review and not a.reviewer) or (not review and a.barber_id is null)
   then raise insufficient_privilege; end if;
 if p_action is not null then
   select * into b from qa_finance.case_owner where ticket=p_ticket
     and ((not review and barber_id=a.barber_id) or (review and barber_id is distinct from a.barber_id)) for update;
   if not found then raise insufficient_privilege; end if;
   if p_request is null or p_body is null or length(btrim(p_body)) not between 8 and 1500
     or p_body !~ '[^[:space:]]' then raise exception 'invalid statement'; end if;
   if (review and p_action not in ('verify','approve','deny','uphold','overturn'))
     or (not review and p_action not in ('evidence','appeal')) then raise insufficient_privilege; end if;
   perform 1 from qa_finance.refund_cases where charge=b.charge for update;
   select * into prev from qa_finance.case_notes where author=u and request=p_request;
   if found then
     if (prev.ticket,prev.action,prev.body,prev.mode) is distinct from (p_ticket,p_action,p_body,p_mode)
       then raise exception 'request conflict'; end if;
   else
     select * into strict v from qa_finance.refund_position where charge=b.charge;
     select coalesce(max(seq),0)::text||'/'||(select coalesce(max(seq),0) from qa_finance.refund_events where charge=b.charge)
       into ver from qa_finance.case_notes where ticket=b.ticket;
     if ver is distinct from p_version then raise exception 'stale case'; end if;
     if p_action in ('evidence','verify') and v.decision not in ('pending','appeal')
       then raise exception 'case closed'; end if;
     if review and v.decision='appeal' and exists(select from qa_finance.case_notes
       where ticket=b.ticket and author=u and action in ('approve','deny'))
       then raise insufficient_privilege; end if;
     if review and p_action<>'verify' and not exists(
       select from qa_finance.case_notes n where n.ticket=b.ticket and n.author=u and n.action='verify'
       and n.seq>(select coalesce(max(seq),0) from qa_finance.case_notes where ticket=b.ticket and action in ('appeal','evidence')))
       then raise exception 'verify latest evidence first'; end if;
     if p_action='approve' and v.party in ('shop','barber') and nullif(trim(v.agreement_ref),'') is null
       then raise exception 'missing agreement'; end if;
     if p_action not in ('evidence','verify') then
       perform qa_finance.record_refund_event(b.charge,'center:'||u||':'||p_request,p_action,0,0,0,
         (case when review then 'reviewer:' else 'provider:' end)||u,p_body);
     end if;
     insert into qa_finance.case_notes(ticket,author,mode,request,action,body)
       values(b.ticket,u,p_mode,p_request,p_action,p_body);
   end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',o.ticket,'opened',r.opened_at,'reason',r.reason,'party',r.party,'decision',r.decision,
   'contract',nullif(trim(r.agreement_ref),'') is not null,'refund',r.rs+r.rt+r.rf,
   'fee',r.processor_cost-r.credits,'assigned',case when review or r.party='barber' then r.recoverable else 0 end,
   'credit',case when review or r.party='barber' then r.credit_due else 0 end,
   'reversed',r.reversed,'reversalDue',r.reversal_due,'hold',r.review_hold,
   'exposure',case when review then r.platform_fee_exposure end,
   'version',n.last_seq::text||'/'||(select coalesce(max(seq),0) from qa_finance.refund_events where charge=o.charge),
   'independent',not n.original,'verified',n.verified>n.latest,'approved',n.approved,'notes',n.notes
 ) order by r.opened_at desc,o.ticket),'[]'::jsonb) into entries
 from qa_finance.case_owner o join qa_finance.refund_position r using(charge)
 cross join lateral (
   select coalesce(max(seq),0) last_seq,coalesce(bool_or(author=u and action in ('approve','deny')),false) original,
     coalesce(bool_or(action='approve'),false) approved,
     coalesce(max(seq) filter(where action='verify' and author=u),0) verified,
     coalesce(max(seq) filter(where action in ('evidence','appeal')),0) latest,
     coalesce(jsonb_agg(jsonb_build_object('action',action,'body',body,'at',submitted)
       order by seq) filter(where review or action<>'verify'),'[]'::jsonb) notes
   from qa_finance.case_notes where ticket=o.ticket
 ) n where (not review and o.barber_id=a.barber_id) or (review and o.barber_id is distinct from a.barber_id);
 if review then
   summary:=public.qa_refund_report();
 else
   select coalesce(jsonb_agg(jsonb_build_object('amount',round(x.net_transfer_amount*100),
     'status',x.execution_status,'type',x.execution_type,'at',x.created_at) order by x.created_at desc),'[]'::jsonb)
   into payouts from public.payout_executions x join public.payments p on x.payment_id=p.id
   where p.barber_id=a.barber_id and x.target_subject_type='barber' and lower(x.currency)='usd';
   select jsonb_build_object(
     'available',coalesce(sum(round(r.barber_payout_amount*100)) filter(where r.money_routing_status='ready_for_payout'
       and not exists(select from public.payout_executions x where x.payment_id=p.id and x.target_subject_type='barber')),0),
     'pending',coalesce(sum(round(r.barber_payout_amount*100)) filter(where r.money_routing_status='pending'),0))
   into summary from public.payment_routing_records r join public.payments p on r.payment_id=p.id
   where p.barber_id=a.barber_id and lower(r.currency)='usd' and p.payment_status='captured'
   and not exists(select from qa_finance.refund_cases c where c.charge=r.processor_charge_id);
 end if;
 return jsonb_build_object('mode',p_mode,'cases',entries,'summary',summary,'payouts',payouts);
end $$;
revoke all on function qa_finance.center(uuid,text,uuid,text,text,uuid,text) from public,anon,authenticated;
grant execute on function qa_finance.center(uuid,text,uuid,text,text,uuid,text) to service_role;
-- Only the staging server may supply the UID after Supabase auth.getUser().
create function public.qa_center(p_uid uuid,p_mode text,p_ticket uuid default null,p_action text default null,p_body text default null,
 p_request uuid default null,p_version text default null) returns jsonb language sql security invoker set search_path='' as $$
 select qa_finance.center(p_uid,p_mode,p_ticket,p_action,p_body,p_request,p_version)
$$;
revoke all on function public.qa_center(uuid,text,uuid,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.qa_center(uuid,text,uuid,text,text,uuid,text) to service_role;
