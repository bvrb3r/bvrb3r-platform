begin;
set local statement_timeout='15s';
create temporary table identity_checks (combo integer, stage text, ok boolean) on commit drop;
do $identity$
declare
  account_id uuid:=gen_random_uuid();
  user_ref text:='TEST-PILOT-'||left(account_id::text,8);
  desired jsonb; actual jsonb; snapshot jsonb;
  combination integer; stage text; has_barber boolean; has_shop boolean;
begin
  insert into auth.users(id,email,created_at,email_confirmed_at,raw_user_meta_data)
  values(account_id,account_id::text||'@example.invalid',clock_timestamp(),now(),
    jsonb_build_object('signup_username','qt'||left(account_id::text,8),'full_name','Test Pilot'));
  update public.profiles set phone_verified_at=now(),onboarding_state='active' where id=account_id;
  if public.community_age_gate(account_id,date '1990-01-01') is distinct from 'eligible' then raise exception 'Age fixture failed';end if;
  insert into public.barbers(profile_id,reference_code,app_approval_status,status) values(account_id,user_ref,'pending','active');
  insert into public.shops(id,name,neighborhood,city,state,owner_profile_id,app_approval_status)
    values(user_ref,user_ref,'Test','Test','FL',account_id,'pending');
  insert into public.barber_verifications(id,barber_reference,category,legal_name,verification_status,user_id,expiration_date)
    values(user_ref,user_ref,'barber','Test Pilot','pending',account_id,current_date+7);
  insert into public.shop_verifications(id,shop_reference,category,business_name,verification_status,user_id)
    values(user_ref,user_ref,'shop',user_ref,'pending',account_id);
  for combination in 0..3 loop
    foreach stage in array array['pending','rejected','approved','revoked'] loop
      has_barber:=stage='approved' and combination in (1,3);
      has_shop:=stage='approved' and combination in (2,3);
      update public.barbers set app_approval_status=(case when combination in (1,3) and stage in ('approved','revoked') then 'approved' when stage='rejected' then 'rejected' else 'pending' end)::public.approval_status where profile_id=account_id;
      update public.shops set app_approval_status=(case when combination in (2,3) and stage in ('approved','revoked') then 'approved' when stage='rejected' then 'rejected' else 'pending' end)::public.approval_status where owner_profile_id=account_id;
      update public.barber_verifications set verification_status=(case when has_barber then 'approved' when stage='revoked' then 'suspended' when stage='rejected' then 'rejected' else 'pending' end)::public.verification_status where user_id=account_id;
      update public.shop_verifications set verification_status=(case when has_shop then 'verified' when stage='revoked' then 'suspended' when stage='rejected' then 'rejected' else 'pending' end)::public.verification_status where user_id=account_id;
      desired:=jsonb_build_object('barber',has_barber,'shop',has_shop);
      actual:=client_space.badges(account_id);
      snapshot:=public.user_social_v3(account_id,'feed_window',null,'',null,'home',null,0,'');
      if actual is distinct from desired or snapshot#>'{snapshot,badges}' is distinct from desired or snapshot->>'gate' is distinct from 'eligible' then raise exception 'Incorrect identity gate % %', combination,stage;end if;
      insert into identity_checks values(combination, stage, true);
    end loop;
  end loop;
  update public.shop_verifications set verification_status='approved' where user_id=account_id;
  update public.barber_verifications set verification_status='verified',expiration_date=current_date-1 where user_id=account_id;
  if client_space.badges(account_id) is distinct from '{"barber":false,"shop":true}'::jsonb then raise exception 'Expired barber badge';end if;
end $identity$;
select count(*) as checks, count(distinct combo) as combinations, bool_and(ok) as matched from identity_checks;
rollback;
