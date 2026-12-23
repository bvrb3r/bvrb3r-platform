begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); d date:=((now() at time zone 'America/New_York')::date-interval '18 years')::date; receipt uuid;
begin
 if public.issue_signup_age_receipt(d+1,'email') is not null then raise exception 'Minor allowed';end if;
 receipt:=public.issue_signup_age_receipt(d,'email');
 if receipt is null then raise exception 'Birthday rejected';end if;
 if has_function_privilege('authenticated','public.issue_signup_age_receipt(date,text)','execute')
 or has_function_privilege('anon','public.finish_signup_age(uuid,uuid)','execute') then raise exception 'Exposed RPC';end if;
 insert into auth.users(id,email,created_at,raw_user_meta_data) values
 (a,a::text||'@example.invalid',clock_timestamp(),jsonb_build_object('signup_username','qt'||left(a::text,8),'full_name','Test One','signup_age_receipt',receipt)),
 (b,b::text||'@example.invalid',clock_timestamp(),jsonb_build_object('signup_username','qt'||left(b::text,8),'full_name','Test Two','signup_age_receipt',receipt));
 update public.profiles set onboarding_state='awaiting_contact_verification',phone_verified_at=null where id in (a,b);
 if public.finish_signup_age(a)<>'inactive' then raise exception 'Early activation';end if;
 update auth.users set email_confirmed_at=now() where id in (a,b);
 if public.finish_signup_age(a)<>'inactive' then raise exception 'Skipped phone';end if;
 update public.profiles set phone_verified_at=now(),onboarding_state='active' where id in (a,b);
 if public.finish_signup_age(a)<>'eligible' then raise exception 'Home blocked';end if;
 if public.finish_signup_age(b)<>'required' then raise exception 'Replay';end if;
 if public.finish_signup_age(a)<>'eligible' then raise exception 'Reload';end if;
 perform public.user_social_v3(a);
 if not exists(select from client_space.adult_access where actor=a and eligible and source='declared') then raise exception 'Declaration missing';end if;
end $$;select 'pass' as signup_flow;rollback;