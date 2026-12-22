begin;
do $$ declare a uuid; b uuid; r text; expected jsonb; oldname text; newname text; p uuid; v jsonb; ids uuid[]:='{}'; begin
for i in 0..3 loop
 a:=gen_random_uuid(); ids:=array_append(ids,a);r:=a::text; oldname:='qatest' || left(r,8); newname:=oldname || '_updated';
 insert into auth.users(id,email,raw_user_meta_data) values(a,r||'@example.invalid',jsonb_build_object('signup_username',upper(oldname),'full_name','QA Sample'));
 update public.profiles set phone_verified_at=now(),onboarding_state='active' where id=a;
 perform public.community_age_gate(a,date '1990-01-01');
 if i in (1,3) then
 insert into public.barbers(profile_id,reference_code,app_approval_status,status) values(a,r,'approved','active');
 insert into public.barber_verifications(id,user_id,barber_reference,category,legal_name,verification_status) values(r,a,r,'barber','QA test','approved');
 end if;
 if i in (2,3) then
 insert into public.shops(id,owner_profile_id,name,neighborhood,city,state,app_approval_status) values(r,a,'QA test','test','Tampa','FL','approved');
 insert into public.shop_verifications(id,user_id,shop_reference,category,business_name,verification_status) values(r,a,r,'shop','QA test','approved');
 end if;
 expected:=jsonb_build_object('barber',i in (1,3),'shop',i in (2,3));
 if client_space.badges(a) is distinct from expected then raise exception 'initial badge mismatch %',i; end if;
 perform public.save_user_handle(a,newname,oldname);
 if public.user_social_v3(a,surface=>'profile')->'badges' is distinct from expected or not exists(select from public.profiles where id=a and public_username=newname) then raise exception 'profile mismatch %',i; end if;
 end loop;
 for i in 1..4 loop
 a:=ids[i]; b:=ids[(i%4)+1];
 perform public.user_social_v3(a,'bio',null,'Staging social QA');
 perform public.user_social_v3(a,'post',null,'QA culture #qa'||i);
 select id into strict p from client_space.posts where actor=a and not story;
 perform public.user_social_v3(a,'story',null,'QA story');
 perform public.user_social_v3(b,'follow',a);
 perform public.user_social_v3(a,'follow',b);
 perform public.user_social_v3(b,'like',p);
 perform public.user_social_v3(b,'save',p);
 perform public.user_social_v3(b,'reply',p,'Nice cut!');
 v:=public.user_social_v3(b,surface=>'saved');
 if not (v->'posts' @> jsonb_build_array(jsonb_build_object('id',p,'liked',true,'saved',true))) then raise exception 'save/like';end if;
 perform public.user_social_v3(a,'message',b,'Hello QA');
 v:=public.user_social_v3(b,surface=>'chat',subject=>a);
 if not (v->'messages' @> '[{"body":"Hello QA"}]'::jsonb) then raise exception 'chat';end if;
 perform public.user_social_v3(b,'seen',a);
 perform public.user_social_v3(b,'block',a);
 if client_space.can_chat(a,b) or client_space.viewable(b,p) then raise exception 'blocked';end if;
 perform public.user_social_v3(b,'unblock',a);
 perform public.user_social_v3(b,'report',p);
 if client_space.viewable(b,p) then raise exception 'report';end if;
 perform public.user_social_v3(a,'delete',p);
 if exists(select from client_space.posts where id=p) then raise exception 'delete';end if;
 end loop; end $$;
 select '4 passed' as checks;rollback;
