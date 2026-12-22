begin;
create temporary table qa_people on commit drop as select id,public_username u from public.profiles where public_username in ('niabrooks_qa','malikreed_qa','andreellis_qa','imaralane_qa');
do $$begin if (select count(*) from qa_people)<>4 then raise exception 'Requires four staging fixtures';end if;end $$;
do $$
declare a uuid;b uuid;c uuid;p uuid;r uuid;v jsonb;child uuid;
begin
 for a in select id from qa_people loop
 v:=public.user_social_v3(a,surface=>'connections');
 if jsonb_array_length(v->'followingList')<>2 then raise exception 'following';end if;
 b:=(v->'followingList'->0->>'id')::uuid;
 v:=public.user_social_v3(a,surface=>'discover');
 c:=(v->'suggested'->0->>'id')::uuid;
 if c is null or c=a or c=b then raise exception 'recommendation';end if;
 perform public.user_social_v3(a,'hide_person',c);
 if public.user_social_v3(a,surface=>'discover')->'suggested' @> jsonb_build_array(jsonb_build_object('id',c)) then raise exception 'hide';end if;
 perform public.user_social_v3(a,'post',null,'QA test thread');
 select id into strict p from client_space.posts where actor=a and body='QA test thread';
 perform public.user_social_v3(b,'reply',p,'root');
 select id into strict r from client_space.replies where post=p;
 v:=public.user_social_v3(a,'thread',r,'response',surface=>'post',subject=>p);
 if not(v->'posts'->0->'replies' @> jsonb_build_array(jsonb_build_object('parent',r,'body','response'))) then raise exception 'thread';end if;
 select id into strict child from client_space.replies where parent_id=r;
 begin perform public.user_social_v3(a,'thread',child,'nested');raise exception 'deep';exception when others then if sqlerrm<>'Reply unavailable' then raise;end if;end;
 perform public.user_social_v3(b,'remove_reply',r);
 if not exists(select from client_space.replies where id=child and parent_id is null) then raise exception 'parent delete';end if;
 select target into strict b from client_space.edges where actor=a and kind='follow' and client_space.can_chat(a,target) order by target limit 1;
 perform public.user_social_v3(a,'share_post',b,p::text);
 if not(public.user_social_v3(b,surface=>'chat',subject=>a)->'messages' @> jsonb_build_array(jsonb_build_object('link',p))) then raise exception 'share';end if;
 perform public.user_social_v3(a,'delete',p);
 if public.user_social_v3(b,surface=>'chat',subject=>a)->'messages' @> jsonb_build_array(jsonb_build_object('link',p)) then raise exception 'deleted link';end if;
 end loop;
end $$;select 'passed 4 members' passed;
do $$declare a uuid;b uuid;v jsonb;begin
select id into strict a from qa_people where u='niabrooks_qa';
select target into strict b from client_space.edges where actor=a and kind='follow' and client_space.can_chat(a,target) order by target limit 1;
update client_space.adult_access set eligible=false where actor=a;
if client_space.can_chat(b,a) or client_space.invitable(b,a) then raise exception 'underage contact';end if;
v:=public.user_social_v3(b,surface=>'discover',term=>'niabrooks_qa');
if jsonb_array_length(v->'people')<>0 or v->'posts' @> jsonb_build_array(jsonb_build_object('author',a)) then raise exception 'underage discovery';end if;
begin perform public.user_social_v3(a,'message',b,'Should fail');raise exception 'underage sent';exception when others then if sqlerrm<>'Adult eligibility required' then raise;end if;end;
update client_space.adult_access set eligible=true where actor=a;
end $$;
do $$declare a uuid;b uuid;c uuid;p uuid;v jsonb;begin
for a in select id from qa_people loop
 select target into strict b from client_space.edges where actor=a and kind='follow' and client_space.can_chat(a,target) order by target limit 1;
 v:=public.user_social_v3(a,surface=>'connections',page_no=>1);
 if jsonb_array_length(v->'followingList')<>0 then raise exception 'page overflow';end if;
 update client_space.posts set archived=true where actor=b;
 if not(public.user_social_v3(a,surface=>'connections')->'followingList' @> jsonb_build_array(jsonb_build_object('id',b))) then raise exception 'empty author';end if;
 perform public.user_social_v3(a,'post',null,'Block test');
 select id into strict p from client_space.posts where actor=a and body='Block test';
 perform public.user_social_v3(a,'share_post',b,p::text);
 perform public.user_social_v3(a,'block',b);
 if client_space.viewable(b,p) or client_space.can_chat(a,b) or public.user_social_v3(a,surface=>'connections')->'followingList' @> jsonb_build_array(jsonb_build_object('id',b)) then raise exception 'block leak';end if;
 exit;
end loop;
end $$;select 'pass' as privacy;
rollback;