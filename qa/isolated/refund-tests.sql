begin;
-- A failure must raise, even when PostgreSQL assertions are disabled.
do $$
declare k text; role_name text; reason_name text; expected text; pos record; n int:=0;
begin
 for role_name in select unnest(array['independent','booth','autobooth','employee','owner','unknown']) loop
 for reason_name in select unnest(array['quality','barber_cancel','service_failure','barber_no_show','shop_closed','app_error','duplicate_charge','client_change','client_no_show','fraud','chargeback','unknown']) loop
   n:=n+1; k:='qa_matrix_'||n;
   expected:=case when reason_name in ('fraud','chargeback','unknown') then 'investigate'
     when reason_name in ('client_change','client_no_show') then 'cancellation_review'
     when reason_name in ('app_error','duplicate_charge') then 'platform'
     when reason_name='shop_closed' or role_name in ('employee','owner') then 'shop'
     when role_name='unknown' then 'investigate' else 'barber' end;
   insert into qa_finance.refund_cases(charge,relationship,reason,service,tip,booking_fee,processor_cost,transferred,agreement_ref)
    values(k,role_name,reason_name,5500,700,407,222,6200,'signed-qa');
   perform qa_finance.record_refund_event(k,k||'r','refund',5500,700,407,'stripe','refund-id');
   perform qa_finance.record_refund_event(k,k||'r','refund',5500,700,407,'stripe','refund-id');
   select * into strict pos from qa_finance.refund_position where charge=k;
   if pos.party<>expected or pos.recoverable<>0 or pos.reversal_due<>6200 or not pos.review_hold then raise exception 'pre-review %',k; end if;
   if expected not in ('investigate','cancellation_review') then
     perform qa_finance.record_refund_event(k,k||'a','approve',0,0,0,'reviewer:1','case review');
     perform qa_finance.record_refund_event(k,k||'v','reversal',6200,0,0,'stripe','transfer');
     select * into strict pos from qa_finance.refund_position where charge=k;
     if pos.recoverable<>(case when expected='platform' then 0 else 222 end) or pos.review_hold or pos.reversal_due<>0 then raise exception 'post review %',k; end if;
   end if;
 end loop;
 end loop;
 if n<>72 then raise exception 'matrix incomplete'; end if;
end $$;
do $$
declare p record; x record; blocked boolean; k text:='qa_matrix_1';
begin
 insert into qa_finance.eligible_service values
 ('simulated service only',k,100,'barber','service','synthetic'),
 ('service','qa_matrix_2',200,'barber','service','synthetic'),
 ('service3','qa_matrix_3',75,'barber','service','synthetic');
 for x in select * from (values
 ('bad8','service_recovery',1,0,0),('bad1','refund',1,0,0),('bad2','reversal',1,0,0),('bad3','service_recovery',223,0,0),
 ('bad4','service_recovery',1,1,0),('bad5','fee_credit',0,0,223),('bad6','payroll',1,0,0),
 ('bad7','service_recovery',-1,0,0),('qa_matrix_1r','refund',0,700,0)) as t(ref,kind,s,t,f) loop
   blocked:=false;
   begin perform qa_finance.record_refund_event(k,x.ref,x.kind,x.s,x.t,x.f,'qa','test');
   exception when raise_exception then blocked:=true; end;
   if not blocked then raise exception 'unsafe operation %',x.ref; end if;
 end loop;
 perform qa_finance.record_refund_event(k,'take','service_recovery',100,0,0,'qa','simulated service only');
 begin
   perform qa_finance.record_refund_event(k,'reuse','service_recovery',1,0,0,'qa','simulated service only');
   raise exception 'reused service' using errcode='22000';
 exception when unique_violation then null; end;
 begin
   perform qa_finance.record_refund_event('qa_matrix_2','cross','service_recovery',1,0,0,'qa','simulated service only');
   raise exception 'cross provider' using errcode='22000';
 exception when raise_exception then null; end;
 perform qa_finance.record_refund_event(k,'appeal','appeal',0,0,0,'provider','appeal');
 select * into strict p from qa_finance.refund_position where charge=k;
 if not p.review_hold or p.recoverable<>0 then raise exception 'appeal hold'; end if;
 begin
   perform qa_finance.record_refund_event(k,'bias','uphold',0,0,0,'reviewer:1','same reviewer');
   raise exception 'bias accepted' using errcode='22000';
 exception when raise_exception then null; end;
 perform qa_finance.record_refund_event(k,'overturn','overturn',0,0,0,'reviewer:2','review');
 select * into strict p from qa_finance.refund_position where charge=k;
 if p.credit_due<>100 or p.recoverable<>0 then raise exception 'credit'; end if;
 k:='qa_matrix_2';
 perform qa_finance.record_refund_event(k,'credit','fee_credit',0,0,22,'stripe','fee adjustment');
 perform qa_finance.record_refund_event(k,'take2','service_recovery',200,0,0,'qa','service');
 select * into strict p from qa_finance.refund_position where charge=k;
 if p.platform_fee_exposure<>0 or p.recoverable<>0 then raise exception 'cost recovery'; end if;
 k:='qa_matrix_3';
 perform qa_finance.record_refund_event(k,'appeal2','appeal',0,0,0,'barber','appeal');
 perform qa_finance.record_refund_event(k,'up','uphold',0,0,0,'reviewer:2','evidence');
 perform qa_finance.record_refund_event(k,'part','service_recovery',75,0,0,'qa','service3');
 perform qa_finance.record_refund_event(k,'writeoff','write_off',0,0,0,'reviewer:2','insolvent');
 select * into strict p from qa_finance.refund_position where charge=k;
 if p.platform_fee_exposure<>147 or p.credit_due<>0 or p.recoverable<>0 then raise exception 'writeoff'; end if;
 perform qa_finance.record_refund_event('qa_matrix_4','cb','dispute',0,0,0,'stripe','chargeback');
 if not (select review_hold from qa_finance.refund_position where charge='qa_matrix_4') then raise exception 'chargeback'; end if;
end $$;
do $$
declare p record; k text; n int;
begin
 foreach k in array array['qa_partial','qa_tip','qa_no_contract','qa_unpaid'] loop
 insert into qa_finance.refund_cases(charge,relationship,reason,service,tip,booking_fee,processor_cost,transferred,agreement_ref)
 values(k,'independent','quality',5500,700,407,222,case when k='qa_unpaid' then 0 else 6200 end,case when k='qa_no_contract' then null else 'signed' end);
 perform qa_finance.record_refund_event(k,k||'1','refund',case when k='qa_tip' then 0 else 1000 end,case when k='qa_tip' then 700 else 0 end,0,'stripe','item');
 if k='qa_partial' then perform qa_finance.record_refund_event(k,k||'2','refund',1750,0,0,'stripe','item2'); end if;
 perform qa_finance.record_refund_event(k,k||'a','approve',0,0,0,'reviewer:2','review');
 select * into strict p from qa_finance.refund_position where charge=k;
 if (k='qa_partial' and (p.assigned<>92 or p.reversal_due<>2750 or p.rt<>0))
 or (k in ('qa_tip','qa_no_contract') and p.assigned<>0)
 or (k='qa_unpaid' and (p.earnings_unpaid<>5200 or p.reversal_due<>0)) then raise exception 'partial %',k; end if;
 end loop;
 select count(*) into n from generate_series(1,120000) g
 where qa_finance.fee_share(g%300, g+300, g) is distinct from floor((2::bigint*(g%300)*g+g+300)/(2::numeric*(g+300)))::bigint
 or qa_finance.fee_share(g%300,g+300,g)>g%300
 or qa_finance.fee_share(g%300,g+300,g)<qa_finance.fee_share(g%300,g+300,g-1);
 if n<>0 then raise exception 'fee allocation mismatch %',n; end if;
end $$;
select count(*) as tested_cases, count(*) filter(where relationship='employee' and party='barber') employee_errors,
 (select count(*) from qa_finance.refund_events where charge='qa_matrix_1' and kind='refund') replay_count
 from qa_finance.refund_position where charge like 'qa_%';
rollback;
