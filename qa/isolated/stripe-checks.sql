-- Run only in the disposable test database with one completed QA booking.
begin;
set local role service_role;
do $$
declare pi text; tr text; n int;
begin
 select provider_payment_intent_id into strict pi from public.payments where payment_type='booking';
 select processor_transfer_id into strict tr from public.payout_executions where execution_type='transfer';
 if (public.qa_stripe_report()->>'exceptions')::int<>2 then raise exception 'missing provider events'; end if;
 perform public.qa_store_event('evt_qa1','payment_intent.succeeded',pi,6607,'usd',1700000000);
 perform public.qa_store_event('evt_qa1','payment_intent.succeeded',pi,6607,'usd',1700000000);
 perform public.qa_store_event('evt_qa2','transfer.created',tr,6200,'usd',1700000000);
 if (public.qa_stripe_report()->>'matched')::int<>2 or (public.qa_stripe_report()->>'exceptions')::int<>0 then raise exception 'match or replay'; end if;
 perform public.qa_store_event('evt_qa3','transfer.created','tr_extra',500,'usd',1700000000);
 perform public.qa_store_event('evt_qa4','transfer.reversed',tr,1,'usd',1700000000);
 if (public.qa_stripe_report()->>'exceptions')::int<>2 then raise exception 'unmatched/reversed'; end if;
end $$;
reset role;
update qa_finance.stripe_inbox set amount=6606 where event_id='evt_qa1';
do $$ begin
 if not exists(select from qa_finance.stripe_checks where result='amount_or_currency') then raise exception 'mismatch missed'; end if;
 if has_function_privilege('anon','public.qa_webhook_key()','execute') or has_function_privilege('authenticated','public.qa_stripe_report()','execute') then raise exception 'permissions'; end if;
end $$;
insert into qa_finance.refunded_probes values ('pi_probe','ch_probe','re_probe','txn_debit','txn_credit',6607,222,now());
select public.qa_store_event('evt_probe','payment_intent.succeeded','pi_probe',6607,'usd',1700000000);
do $$ begin if exists(select from qa_finance.confirmed_probes) then raise exception 'missing refund accepted'; end if; end $$;
select public.qa_store_event('evt_back','charge.refunded','ch_probe',6607,'usd',1700000001);
do $$ begin if (public.qa_stripe_report()->>'testFeesCents')::int<>222 then raise exception 'probe fee missing'; end if; end $$;
rollback;
