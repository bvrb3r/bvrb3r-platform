begin;
create temporary table qa_people on commit drop as select id,public_username u from public.profiles where public_username in ('niabrooks_qa','malikreed_qa','andreellis_qa','imaralane_qa');
do $$begin if (select count(*) from qa_people)<>4 then raise exception 'Requires four staging fixtures';end if;end $$;
do $$ declare a uuid;d date:=((now() at time zone 'America/New_York')::date-interval '18 years')::date; begin
select id into strict a from qa_people where u='niabrooks_qa';
delete from client_space.adult_access where actor=a;
if public.community_age_gate(a)<>'required' then raise exception 'missing check';end if;
begin perform public.user_social_v3(a);raise exception 'no check';exception when others then if sqlerrm<>'Adult eligibility required' then raise;end if;end;
if public.community_age_gate(a,d+1)<>'underage' then raise exception 'day before';end if;
if public.community_age_gate(a,d-5)<>'underage' then raise exception 'retry';end if;
begin perform public.user_social_v3(a,'post',null,'Must be denied');raise exception 'allowed';exception when others then if sqlerrm<>'Adult eligibility required' then raise;end if;end;
delete from client_space.adult_access where actor=a;
if public.community_age_gate(a,d)<>'eligible' then raise exception 'birthday';end if;
perform public.user_social_v3(a);
end $$;select 'passed' age_boundary;
do $$declare a uuid;k text;v jsonb;p uuid;begin for a in select id from qa_people loop
k:=jsonb_build_object('token',gen_random_uuid(),'keys',jsonb_build_array(a||'/'||gen_random_uuid()||'.webp',a||'/'||gen_random_uuid()||'.webp'))::text;
perform public.user_social_v3(a,'post',null,'QA photo set',k);
v:=public.user_social_v3(a,'post',null,'QA photo set',k);
if v->>'duplicate' is distinct from 'true' then raise exception 'duplicate';end if;
select id into strict p from client_space.posts where actor=a and body='QA photo set';
v:=public.user_social_v3(a,surface=>'post',subject=>p);
if v->'posts'->0->>'media' is distinct from k::jsonb->'keys'->>0 or v->'posts'->0->'photos'->>0 is distinct from k::jsonb->'keys'->>1 then raise exception 'image order';end if;
begin perform public.user_social_v3(a,'story',null,'QA story',k);raise exception 'invalid story';exception when others then if sqlerrm<>'Invalid attachments' then raise;end if;end;
begin perform public.user_social_v3(a,'post',null,'QA photo set',replace(k,a::text,gen_random_uuid()::text));raise exception 'unowned image';exception when others then if sqlerrm<>'Invalid attachments' then raise;end if;end;
end loop;end $$;select '4 passed' as carousel;
rollback;