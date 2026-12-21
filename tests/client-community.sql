-- Only inside a transaction that ends in ROLLBACK on isolated staging.
do $$
declare a uuid; b uuid; i int; x jsonb; p uuid; other uuid;
begin
 if has_function_privilege('authenticated','public.user_social_v3(uuid,text,uuid,text,text,text,uuid,int,text)','execute') or has_function_privilege('anon','public.user_social_v3(uuid,text,uuid,text,text,text,uuid,int,text)','execute') then raise exception 'Unsafe grants'; end if;
 for i in 0..3 loop
 a:=gen_random_uuid();
 insert into auth.users(id,email) values(a,a||'@example.invalid');
 insert into public.profiles(id,role,email,full_name) values(a,'client_user',a||'@example.invalid','Fixture') on conflict(id) do nothing;
 perform public.user_social_v3(a,'apply',null,'barber:Test request');
 perform public.user_social_v3(a,'apply',null,'shop:Test request');
 if client_space.badges(a)<> '{"barber":false,"shop":false}'::jsonb then raise exception 'Self approval'; end if;
 if i%2=1 then
 insert into public.barbers(profile_id,reference_code,app_approval_status) values(a,a::text,'approved');
 insert into public.barber_verifications(id,user_id,barber_reference,category,legal_name,verification_status) values(a::text,a,a::text,'barber','Fixture','verified');
 end if;
 if i>=2 then
 insert into public.shops(id,owner_profile_id,name,neighborhood,city,state,app_approval_status) values(a::text,a,'Fixture','Test','Test','FL','approved');
 insert into public.shop_verifications(id,user_id,shop_reference,category,business_name,verification_status) values(a::text,a,a::text,'shop','Fixture','verified');
 end if;
 x:=public.user_social_v3(a);
 if x->'badges'<>jsonb_build_object('barber',i%2=1,'shop',i>=2) then raise exception 'Wrong badges %',i; end if;
 if i=0 then other:=a; end if;
 if i%2=0 then
   begin
     perform public.client_workspace_v1(a,'barber');
     raise exception 'Unapproved barber opened dashboard';
   exception when raise_exception then if sqlerrm <> 'Access denied' then raise; end if; end;
 end if;
 if i<2 then
   begin
     perform public.client_workspace_v1(a,'shop');
     raise exception 'Unapproved owner opened dashboard';
   exception when raise_exception then if sqlerrm <> 'Access denied' then raise; end if; end;
 end if;
 perform public.client_workspace_v1(a,'client');
 if i>=2 then
   if jsonb_array_length(public.client_workspace_v1(a,'shop'))<>1 then raise exception 'Wrong shop scope'; end if;
 end if;
 if i%2=1 then perform public.client_workspace_v1(a,'barber'); end if;
 end loop;
 update public.barber_verifications set expiration_date=current_date-1 where user_id=a;
 if client_space.badges(a) is distinct from '{"barber":false,"shop":true}'::jsonb then raise exception 'Expired license still active'; end if;
 update public.barber_verifications set expiration_date=current_date where user_id=a;
 if client_space.badges(a) is distinct from '{"barber":true,"shop":true}'::jsonb then raise exception 'Incorrect expiration boundary'; end if;
 update public.barber_verifications set verification_status='suspended' where user_id=a;
 if client_space.badges(a)<> '{"barber":false,"shop":true}'::jsonb then raise exception 'Revocation failed'; end if;
 begin
   perform public.client_workspace_v1(a,'barber');
   raise exception 'Revoked dashboard opened';
 exception when raise_exception then if sqlerrm <> 'Access denied' then raise; end if; end;
 perform public.client_review_v1(a,other,'shop','under_review',now());
 if public.user_social_v3(other)->'requests'->>'shop'<>'under_review' then raise exception 'Missing status'; end if;
 begin
   perform public.client_review_v1(a,other,'shop','closed',now());
   raise exception 'Unverified request closed';
 exception when raise_exception then if sqlerrm <> 'Verification required' then raise; end if; end;
 x:=public.user_social_v3(a,'post',null,'Test post');
 select id into strict p from client_space.posts where actor=a;
 perform public.user_social_v3(other,'follow',a);
 perform public.user_social_v3(other,'like',p);
 perform public.user_social_v3(other,'save',p);
 perform public.user_social_v3(other,'reply',p,'Looks good');
 x:=public.user_social_v3(other,'delete',p);
 if not (x->'posts' @> jsonb_build_array(jsonb_build_object('id',p,'liked',true,'saved',true,'following',true,'likes',1,'replies','[{"body":"Looks good"}]'::jsonb))) then raise exception 'Social actions failed'; end if;
 x:=public.user_social_v3(other,'block',a);
 if x::text like '%'||p||'%' then raise exception 'Block failed'; end if;
 perform public.user_social_v3(a,'story',null,'Story');
 update client_space.posts set created=now()-interval '25 hours' where actor=a and story;
 if exists(select from jsonb_array_elements(public.user_social_v3(a)->'posts') t where t->>'author'=a::text and t->>'story'='true') then raise exception 'Story expiry failed'; end if;
 update public.shop_verifications set verification_status='suspended' where user_id=a;
 if client_space.badges(a) is distinct from '{"barber":false,"shop":false}'::jsonb then raise exception 'Shop revocation failed'; end if;
 begin
   perform public.client_workspace_v1(a,'shop');
   raise exception 'Revoked owner opened dashboard';
 exception when raise_exception then if sqlerrm <> 'Access denied' then raise; end if; end;
 perform public.client_workspace_v1(a,'client');
end $$;
select 'four accounts, request separation, revocation, engagement, ownership, block, story expiry passed' as result;
