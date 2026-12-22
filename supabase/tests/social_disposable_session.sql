begin;
set local statement_timeout='20s';
create temporary table social_sample(started timestamptz,finished timestamptz,elapsed float) on commit drop;
do $$ declare a uuid:=gen_random_uuid(); t timestamptz; p uuid; v jsonb; key text;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,a::text||'@example.invalid',jsonb_build_object('signup_username','qa'||left(a::text,8),'full_name','Concurrent QA'));
 update public.profiles set phone_verified_at=now(),onboarding_state='active' where id=a;
 if public.community_age_gate(a)<>'required' then raise exception 'Age not requested';end if;
 perform public.community_age_gate(a,date '1990-01-01');
 key:=jsonb_build_object('token',gen_random_uuid(),'keys',jsonb_build_array(a||'/'||gen_random_uuid()||'.webp'),'descriptions',jsonb_build_array('Green jacket at sunset'))::text;
 perform public.user_social_v3(a,'post',null,'Disposable test',key);
 if public.user_social_v3(a,'post',null,'Disposable test',key)->>'duplicate' is distinct from 'true' then raise exception 'duplicate';end if;
 select id into strict p from client_space.posts where actor=a;
 for j in 1..20 loop
  t:=clock_timestamp();
  v:=public.user_social_v3(a,surface=>'profile');
  if (v->'person'->>'id')::uuid is distinct from a or jsonb_array_length(v->'posts')<>1 or v->'posts'->0->'descriptions'->>0 is distinct from 'Green jacket at sunset' then raise exception 'isolation';end if;
  insert into social_sample values(t,clock_timestamp(),extract(epoch from (clock_timestamp()-t))*1000);
 end loop;
 perform public.user_social_v3(a,'delete',p);
 if exists(select from client_space.posts where actor=a) then raise exception 'failed cleanup';end if;
end $$;
select count(*) as n,extract(epoch from min(started)) as t0,extract(epoch from max(finished)) as t1,round(percentile_cont(0.95) within group(order by elapsed)::numeric,2) as p95 from social_sample;
rollback;