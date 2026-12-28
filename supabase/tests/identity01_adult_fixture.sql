-- Stage-only, within the enclosing rollback transaction. Use fresh subjects
-- and the same contact and age gates as the signup lifecycle test.
create function pg_temp.qa_adult(subject uuid, slot integer, label text)
returns void language plpgsql as $fixture$
declare
  receipt uuid;
  destination text := '+1813555018' || slot::text;
  challenge uuid;
  attempt integer;
begin
  if slot not between 0 and 9 or exists(select from public.profiles where id=subject)
    then raise exception 'Invalid test fixture'; end if;
  receipt := public.issue_signup_age_receipt(date '1990-01-01','email');
  if receipt is null then raise exception 'No signup receipt'; end if;
  insert into auth.users(id,email,created_at,raw_user_meta_data)
    values(subject,subject::text||'@example.invalid',clock_timestamp(),
      jsonb_build_object('signup_username','qa'||left(subject::text,8),
        'full_name',label,'phone',destination,'signup_age_receipt',receipt,
        'primary_onboarding_role','client'));
  if public.finish_signup_age(subject) is distinct from 'inactive' then
    raise exception 'Unconfirmed user admitted';
  end if;
  update auth.users set email_confirmed_at=clock_timestamp() where id=subject;
  insert into public.phone_verification_challenges(profile_id,phone,code_hash,expires_at)
    values(subject,destination,'fixture',clock_timestamp()+interval '1 minute')
    returning id into challenge;
  attempt:=public.staging_contact_check_v1(subject,challenge,destination,0);
  if attempt is distinct from 1 or public.finish_signup_age(subject) is distinct from 'inactive' then
    raise exception 'Contact gate mismatch';
  end if;
  if public.staging_contact_check_v1(subject,challenge,destination,attempt) is distinct from attempt then
    raise exception 'Contact confirmation failed';
  end if;
  update public.profiles set onboarding_state='active' where id=subject;
  if public.finish_signup_age(subject) is distinct from 'eligible' then
    raise exception 'Adult eligibility failed';
  end if;
end $fixture$;
