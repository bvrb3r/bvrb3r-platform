begin;
set local statement_timeout='12s';
do $test$
declare
  uid uuid:=gen_random_uuid(); first_id uuid; current_id uuid;
  phone_a text:='+18135550142'; phone_b text:='+18135550143'; k integer;
begin
  if has_function_privilege('anon','public.staging_contact_check_v1(uuid,uuid,text,integer)','execute')
     or has_function_privilege('authenticated','public.staging_contact_check_v1(uuid,uuid,text,integer)','execute')
     or not has_function_privilege('service_role','public.staging_contact_check_v1(uuid,uuid,text,integer)','execute')
     then raise exception 'Contact RPC grant mismatch'; end if;
  insert into auth.users(id,email,created_at,email_confirmed_at,raw_user_meta_data)
    values(uid,uid::text||'@example.invalid',clock_timestamp(),now(),
      jsonb_build_object('signup_username','qt'||left(uid::text,8),'full_name','Test Pilot'));
  update public.profiles set phone=phone_a, phone_verified_at=null where id=uid;
  insert into public.phone_verification_challenges(profile_id,phone,code_hash,expires_at,created_at)
    values(uid,phone_a,'fixture',now()+interval '1 minute',now()-interval '1 minute') returning id into first_id;
  if public.staging_contact_check_v1(uid,first_id,phone_a,1)<>0 then raise exception 'Unreserved';end if;
  if public.staging_contact_check_v1(uid,first_id,phone_b,0)<>0 then raise exception 'Destination';end if;
  if public.staging_contact_check_v1(gen_random_uuid(),first_id,phone_a,0)<>0 then raise exception 'Wrong subject';end if;
  for k in 1..5 loop
    if public.staging_contact_check_v1(uid,first_id,phone_a,0)<>k then raise exception 'Reservation';end if;
  end loop;
  if public.staging_contact_check_v1(uid,first_id,phone_a,0)<>-1 then raise exception 'Limit';end if;
  insert into public.phone_verification_challenges(profile_id,phone,code_hash,expires_at)
    values(uid,phone_a,'fixture',now()-interval '1 second') returning id into current_id;
  if public.staging_contact_check_v1(uid,current_id,phone_a,0)<>0 then raise exception 'Expiry';end if;
  if public.staging_contact_check_v1(uid,first_id,phone_a,1)<>0 then raise exception 'Superseded';end if;
  update public.phone_verification_challenges set expires_at=now()+interval '1 minute' where id=current_id;
  if public.staging_contact_check_v1(uid,current_id,phone_a,0)<>1 then raise exception 'New request';end if;
  update public.profiles set phone=phone_b where id=uid;
  if public.staging_contact_check_v1(uid,current_id,phone_a,1)<>0 then raise exception 'Changed during verification';end if;
  if exists(select from public.profiles where id=uid and phone_verified_at is not null) then raise exception 'Early verification';end if;
  update public.profiles set phone=phone_a where id=uid;
  if public.staging_contact_check_v1(uid,current_id,phone_a,1)<>1 then raise exception 'Valid transaction';end if;
  if not exists(select from public.phone_verification_challenges c join public.profiles p on p.id=c.profile_id
     where c.id=current_id and p.phone_verified_at=c.consumed_at and p.phone=phone_a) then raise exception 'Incomplete commit';end if;
  if public.staging_contact_check_v1(uid,current_id,phone_a,1)<>0 or
     public.staging_contact_check_v1(uid,first_id,phone_a,1)<>0 then raise exception 'Replay';end if;
end $test$;
select 'pass' as contact_transaction;
rollback;
