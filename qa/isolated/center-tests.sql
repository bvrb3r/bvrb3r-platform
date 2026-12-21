begin;
insert into qa_finance.center_access(uid,barber_id,reviewer)
values ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011',false),
('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000012',true),
('00000000-0000-4000-8000-000000000003',null,true),
('00000000-0000-4000-8000-000000000004',null,true);
insert into qa_finance.refund_cases(charge,relationship,reason,service,tip,booking_fee,processor_cost,transferred,agreement_ref)
select 'center-test-'||i,'independent','quality',5500,700,407,222,0,'QA agreement' from generate_series(1,2) i;
insert into qa_finance.case_owner(charge,barber_id)
select 'center-test-'||i,('00000000-0000-4000-8000-00000000001'||i)::uuid from generate_series(1,2) i;
select qa_finance.record_refund_event('center-test-'||i,'center-refund-'||i,'refund',5500,700,407,'qa','fixture')
 from generate_series(1,2) i;
do $$ begin
 if has_function_privilege('authenticated','public.qa_center(uuid,text,uuid,text,text,uuid,text)','execute')
   or has_function_privilege('anon','public.qa_center(uuid,text,uuid,text,text,uuid,text)','execute')
 then raise exception 'direct caller'; end if;
end $$;
set local role service_role;
do $$
declare
 who uuid; a text:='00000000-0000-4000-8000-000000000001';
 b text:='00000000-0000-4000-8000-000000000002';
 c text:='00000000-0000-4000-8000-000000000003';
 d text:='00000000-0000-4000-8000-000000000004';
 t uuid; other_ticket uuid; v text; q jsonb; req uuid:=gen_random_uuid(); n int;
begin
 who:=(gen_random_uuid()::text)::uuid;
 begin perform public.qa_center(who,'barber'); raise exception 'unassigned' using errcode='22000';
 exception when insufficient_privilege then null; end;
 who:=(b)::uuid;
 other_ticket:=(public.qa_center(who,'barber')#>>'{cases,0,id}')::uuid;
 if exists(select from jsonb_array_elements(public.qa_center(who,'architect')->'cases') x where x->>'id'=other_ticket::text)
 then raise exception 'self-review'; end if;
 who:=(a)::uuid;
 q:=public.qa_center(who,'barber');
 if jsonb_array_length(q->'cases')<>1 then raise exception 'visibility'; end if;
 t:=(q#>>'{cases,0,id}')::uuid; v:=q#>>'{cases,0,version}';
 for n in 1..100 loop
   begin perform public.qa_center(who,'barber',other_ticket,'evidence','wrong account',gen_random_uuid(),v);
    raise exception 'cross barber' using errcode='22000';
   exception when insufficient_privilege then null; end;
   begin perform public.qa_center(who,'architect'); raise exception 'role escalation' using errcode='22000';
   exception when insufficient_privilege then null; end;
   perform public.qa_center(who,'barber',t,'evidence','Client arrived at noon',req,v);
 end loop;
 q:=public.qa_center(who,'barber')#>'{cases,0}';
 if jsonb_array_length(q->'notes')<>1 then raise exception 'replay'; end if;
 begin perform public.qa_center(who,'barber',t,'evidence','Changed text',req,v); raise exception 'replay mismatch' using errcode='22000';
 exception when raise_exception then null; end;
 who:=(c)::uuid;
 begin perform public.qa_center(who,'architect',t,'verify','Old evidence',gen_random_uuid(),v);
  raise exception 'stale accepted' using errcode='22000'; exception when raise_exception then null; end;
 v:=q->>'version';
 begin perform public.qa_center(who,'architect',t,'approve','No verification',gen_random_uuid(),v);
  raise exception 'verification skipped' using errcode='22000'; exception when raise_exception then null; end;
 perform public.qa_center(who,'architect',t,'verify','Private evidence check',gen_random_uuid(),v);
 who:=(a)::uuid;
 q:=public.qa_center(who,'barber')#>'{cases,0}';
 if q::text like '%Private evidence%' then raise exception 'leaked notes'; end if;
 who:=(c)::uuid;
 perform public.qa_center(who,'architect',t,'approve','Verified failure',gen_random_uuid(),q->>'version');
 who:=(a)::uuid;
 q:=public.qa_center(who,'barber')#>'{cases,0}';
 if q->>'assigned'<>'222' then raise exception 'fee'; end if;
 q:=public.qa_center(who,'barber',t,'appeal','Please review my evidence',gen_random_uuid(),q->>'version')#>'{cases,0}';
 if q->>'assigned'<>'0' or q->>'hold'<>'true' then raise exception 'appeal hold'; end if;
 who:=(c)::uuid;
 begin perform public.qa_center(who,'architect',t,'verify','Self appeal',gen_random_uuid(),q->>'version');
  raise exception 'reviewer conflict' using errcode='22000'; exception when insufficient_privilege then null; end;
 who:=(d)::uuid;
 perform public.qa_center(who,'architect',t,'verify','Independent review',gen_random_uuid(),q->>'version');
 who:=(a)::uuid;
 v:=public.qa_center(who,'barber')#>>'{cases,0,version}';
 who:=(d)::uuid;
 perform public.qa_center(who,'architect',t,'overturn','Evidence verified',gen_random_uuid(),v);
 who:=(a)::uuid;
 q:=public.qa_center(who,'barber')#>'{cases,0}';
 if q->>'decision'<>'overturn' or q->>'assigned'<>'0' then raise exception 'overturn'; end if;
end $$;
reset role;
select count(*) actions,count(*) filter(where action='evidence') evidence from qa_finance.case_notes;
rollback;
