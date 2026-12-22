begin;
do $$ declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();handle text:='qatest'||left(b::text,8);begin
insert into auth.users(id,email) values(a,a||'@example.invalid'),(b,b||'@example.invalid');
perform public.save_user_handle(b,handle);
update public.profiles set phone_verified_at=now(),onboarding_state='active' where id=a;
perform public.community_age_gate(a,date '1990-01-01');
if jsonb_array_length(public.user_social_v3(a,surface=>'discover',term=>handle)->'people')<>0 then raise exception 'pending user';end if;
update public.profiles set phone_verified_at=now(),onboarding_state='active' where id in (a,b);
perform public.community_age_gate(b,date '1990-01-01');
if not (public.user_social_v3(a,surface=>'discover',term=>'@'||upper(handle))->'people' @> jsonb_build_array(jsonb_build_object('id',b))) then raise exception 'active user missing';end if;
perform public.user_social_v3(b,'block',a);
if jsonb_array_length(public.user_social_v3(a,surface=>'discover',term=>handle)->'people')<>0 then raise exception 'blocked user';end if;
end $$;select 'pass' discovery;rollback;
