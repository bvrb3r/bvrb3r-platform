-- Prepend supabase/tests/identity01_adult_fixture.sql inside the same rollback-only staging transaction.
-- Run in a rollback-only isolated staging transaction.
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
 u uuid; x jsonb; p uuid;
begin
 if has_function_privilege('authenticated','public.user_social_v3(uuid,text,uuid,text,text,text,uuid,int,text)','execute')
 or has_function_privilege('anon','public.user_social_v3(uuid,text,uuid,text,text,text,uuid,int,text)','execute') then raise exception 'Exposed RPC'; end if;
 foreach u in array array[a,b,c] loop
   perform pg_temp.qa_adult(u,array_position(array[a,b,c],u),'Fixture');
   update public.profiles set public_city='Tampa',public_state='FL' where id=u;
 end loop;
 perform public.user_social_v3(a,'bio',null,'Public intro');
 perform public.user_social_v3(a,'post',null,'First post');
 select id into strict p from client_space.posts where actor=a;
 perform public.user_social_v3(b,'save',p);
 insert into client_space.posts(actor,body,created) select c,'Item '||i,now()+i*interval '1 minute' from generate_series(1,65) i;
 if public.user_social_v3(b,surface=>'saved')->'posts'->0->>'body' is distinct from 'First post' then raise exception 'Save lost'; end if;
 x:=public.user_social_v3(b,surface=>'member',subject=>a);
 if x->'person'->>'bio' is distinct from 'Public intro' or jsonb_array_length(x->'posts')<>1 then raise exception 'Profile'; end if;
 if jsonb_array_length(public.user_social_v3(b,surface=>'nearby',page_no=>1)->'posts')<>30 then raise exception 'Page'; end if;
 perform public.user_social_v3(b,'follow',a);
 begin
  perform public.user_social_v3(b,'message',a,'Denied');
  raise exception 'Stranger chat';
 exception when raise_exception then if sqlerrm<>'Messaging disabled' then raise;end if;end;
 perform public.user_social_v3(a,'follow',b);
 perform public.user_social_v3(b,'message',a,'Private');
 x:=public.user_social_v3(a,surface=>'chat',subject=>b);
 if x->'messages'->0->>'body' is distinct from 'Private' or x->>'unread'<>'1' then raise exception 'Delivery'; end if;
 if public.user_social_v3(c,surface=>'chat',subject=>b)::text like '%Private%' then raise exception 'Leaked chat'; end if;
 if public.user_social_v3(a,'seen',b)->>'unread'<>'0' then raise exception 'Read count'; end if;
 perform public.user_social_v3(a,'inbox',null,'off');
 if client_space.can_chat(a,b) then raise exception 'Inbox off'; end if;
 perform public.user_social_v3(a,'inbox',null,'mutual');
 perform public.user_social_v3(b,'block',a);
 if client_space.can_chat(a,b) or public.user_social_v3(b,surface=>'post',subject=>p)->'posts'<>'[]'::jsonb then raise exception 'Block'; end if;
end $$;
select 'PASS: paging, profile, saves, DM delivery, privacy, read receipts, opt-out and block' as result;
