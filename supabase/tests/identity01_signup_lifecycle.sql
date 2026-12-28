begin;
-- Isolated staging integration. No outbound provider calls or retained users.
-- Emulates only the email provider and server SMS approval decisions.
set local statement_timeout = '12s';
do $lifecycle$
declare
  subject uuid := gen_random_uuid();
  challenge uuid;
  receipt uuid;
  destination text := '+18135550147';
  attempt integer;
begin
  receipt := public.issue_signup_age_receipt(date '1990-01-01','email');
  if receipt is null then raise exception 'Missing age receipt'; end if;
  insert into auth.users(id,email,created_at,raw_user_meta_data)
    values(subject,subject::text||'@example.invalid',clock_timestamp(),
      jsonb_build_object('signup_username','qt'||left(subject::text,8),
        'full_name','Test Pilot','phone',destination,
        'signup_age_receipt',receipt,'primary_onboarding_role','client'));
  if not exists(select from public.profiles where id=subject and phone=destination
      and full_name='Test Pilot' and role::text in ('client','client_user')
      and phone_verified_at is null) then raise exception 'Signup trigger mismatch'; end if;
  if public.finish_signup_age(subject) is distinct from 'inactive' then
    raise exception 'Early admission before confirmation';
  end if;
  update auth.users set email_confirmed_at=clock_timestamp() where id=subject;
  insert into public.phone_verification_challenges(profile_id,phone,code_hash,expires_at)
    values(subject,destination,'fixture',clock_timestamp()+interval '1 minute')
    returning id into challenge;
  attempt := public.staging_contact_check_v1(subject,challenge,destination,0);
  if attempt is distinct from 1 or public.finish_signup_age(subject) is distinct from 'inactive' then
    raise exception 'Early admission during phone check';
  end if;
  if public.staging_contact_check_v1(subject,challenge,destination,attempt) is distinct from attempt then
    raise exception 'Phone transaction failed';
  end if;
  -- The application performs activation after resolving the contact gate.
  update public.profiles set onboarding_state='active' where id=subject;
  if public.finish_signup_age(subject) is distinct from 'eligible' then raise exception 'Home gate'; end if;
  if public.finish_signup_age(subject) is distinct from 'eligible' then raise exception 'Interrupted return'; end if;
  if (select count(*) from public.profiles where id=subject)<>1
     or (select count(*) from client_space.adult_access where actor=subject and eligible)<>1
     or exists(select from public.barbers where profile_id=subject)
     or exists(select from public.shops where owner_profile_id=subject)
     then raise exception 'Unexpected identity duplication or privileges'; end if;
end $lifecycle$;
select 'pass' as staged_registration;
rollback;
