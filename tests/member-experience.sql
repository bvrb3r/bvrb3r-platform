-- Run in a rollback-only isolated staging transaction.
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
 u uuid; x jsonb; p uuid;
begin
 if has_function_privilege('authenticated','public.client_community_v2(uuid,text,uuid,text,text,text,uuid,int)','execute')
 or has_function_privilege('anon','public.client_community_v2(uuid,text,uuid,text,text,text,uuid,int)','execute') then raise exception 'Exposed RPC'; end if;
 foreach u in array array[a,b,c] loop
   insert into public.profiles(id,role,full_name,email,public_city,public_state) values(u,'client_user','Fixture',u||'@example.invalid','Tampa','FL');
 end loop;
 perform public.client_community_v2(a,'bio',null,'Public intro');
 perform public.client_community_v2(a,'post',null,'First post');
 select id into strict p from client_space.posts where actor=a;
 perform public.client_community_v2(b,'save',p);
 insert into client_space.posts(actor,body,created) select c,'Item '||i,now()+i*interval '1 minute' from generate_series(1,65) i;
 if public.client_community_v2(b,surface=>'saved')->'posts'->0->>'body' is distinct from 'First post' then raise exception 'Save lost'; end if;
 x:=public.client_community_v2(b,surface=>'member',subject=>a);
 if x->'person'->>'bio' is distinct from 'Public intro' or jsonb_array_length(x->'posts')<>1 then raise exception 'Profile'; end if;
 if jsonb_array_length(public.client_community_v2(b,surface=>'nearby',page_no=>1)->'posts')<>30 then raise exception 'Page'; end if;
 perform public.client_community_v2(b,'follow',a);
 begin
  perform public.client_community_v2(b,'message',a,'Denied');
  raise exception 'Stranger chat';
 exception when raise_exception then if sqlerrm<>'Messaging disabled' then raise;end if;end;
 perform public.client_community_v2(a,'follow',b);
 perform public.client_community_v2(b,'message',a,'Private');
 x:=public.client_community_v2(a,surface=>'chat',subject=>b);
 if x->'messages'->0->>'body' is distinct from 'Private' or x->>'unread'<>'1' then raise exception 'Delivery'; end if;
 if public.client_community_v2(c,surface=>'chat',subject=>b)::text like '%Private%' then raise exception 'Leaked chat'; end if;
 if public.client_community_v2(a,'seen',b)->>'unread'<>'0' then raise exception 'Read count'; end if;
 perform public.client_community_v2(a,'inbox',null,'off');
 if client_space.can_chat(a,b) then raise exception 'Inbox off'; end if;
 perform public.client_community_v2(a,'inbox',null,'mutual');
 perform public.client_community_v2(b,'block',a);
 if client_space.can_chat(a,b) or public.client_community_v2(b,surface=>'post',subject=>p)->'posts'<>'[]'::jsonb then raise exception 'Block'; end if;
end $$;
select 'PASS: paging, profile, saves, DM delivery, privacy, read receipts, opt-out and block' as result;
