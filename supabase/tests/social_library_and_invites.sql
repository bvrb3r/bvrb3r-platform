-- Only run in isolated staging with the four fictional personas.
begin;
create temporary table qa_people on commit drop as
select id, public_username u from public.profiles
where public_username in ('imaralane_qa','malikreed_qa','niabrooks_qa','andreellis_qa');
do $$begin if (select count(*) from qa_people)<>4 then raise exception 'Missing QA personas';end if;end $$;
do $$ declare a uuid;b uuid;p uuid;v jsonb;begin
for a in select id from qa_people loop
select id into b from qa_people where id<>a order by id limit 1;
perform public.user_social_v3(a,'post',null,'Archive test');
select id into strict p from client_space.posts where actor=a and body='Archive test';
perform public.user_social_v3(b,'save',p);
v:=public.user_social_v3(b,'collect',p,'Trip',surface=>'saved',term=>'Trip');
if not(v->'posts' @> jsonb_build_array(jsonb_build_object('id',p,'collection','Trip'))) then raise exception 'collect';end if;
if public.user_social_v3(a,surface=>'saved')->'collections' ? 'Trip' then raise exception 'leak';end if;
perform public.user_social_v3(b,'rename_collection',null,'Plans',surface=>'saved',term=>'Trip');
begin perform public.user_social_v3(b,'archive',p);raise exception 'wrong owner';exception when others then if sqlerrm<>'Post unavailable' then raise;end if;end;
v:=public.user_social_v3(a,'archive',p,surface=>'archive');
if not (v->'posts' @> jsonb_build_array(jsonb_build_object('id',p,'archived',true))) then raise exception 'archive';end if;
if client_space.viewable(b,p) or public.user_social_v3(b,surface=>'saved')->'posts' @> jsonb_build_array(jsonb_build_object('id',p)) or public.user_social_v3(b,surface=>'archive')->'posts' @> jsonb_build_array(jsonb_build_object('id',p)) then raise exception 'visibility';end if;
perform public.user_social_v3(a,'restore',p);
if not (public.user_social_v3(b,surface=>'saved',term=>'Plans')->'posts' @> jsonb_build_array(jsonb_build_object('id',p))) then raise exception 'restore';end if;
perform public.user_social_v3(b,'remove_collection',null,'',surface=>'saved',term=>'Plans');
if not (public.user_social_v3(b,surface=>'saved')->'posts' @> jsonb_build_array(jsonb_build_object('id',p,'saved',true,'collection',null))) then raise exception 'lost save';end if;
perform public.user_social_v3(a,'delete',p);
end loop;end $$;select '4 pass' as collections;
do $$declare a uuid;b uuid;c uuid;v jsonb;begin
select id into a from qa_people where u='niabrooks_qa';select id into b from qa_people where u='imaralane_qa';select id into c from qa_people where u='andreellis_qa';
-- Isolate the test pair from an earlier interactive decline. Transaction rolls back.
delete from client_space.chat_invites where sender=a and recipient=b;
perform public.user_social_v3(b,'unfollow',a);
perform public.user_social_v3(a,'follow',b);
perform public.user_social_v3(b,'request_setting',null,'no');
if client_space.invitable(a,b) then raise exception 'opt-out';end if;
perform public.user_social_v3(b,'request_setting',null,'yes');
perform public.user_social_v3(a,'ask_chat',b);
if client_space.can_chat(a,b) then raise exception 'premature';end if;
if not(public.user_social_v3(b)->'invites' @> jsonb_build_array(jsonb_build_object('id',a))) then raise exception 'inbox missing';end if;
begin perform public.user_social_v3(c,'accept_chat',a);raise exception 'wrong recipient';exception when others then if sqlerrm<>'Request unavailable' then raise;end if;end;
begin perform public.user_social_v3(a,'ask_chat',b);raise exception 'duplicate';exception when others then if sqlerrm<>'Already requested' then raise;end if;end;
perform public.user_social_v3(b,'decline_chat',a);
if client_space.can_chat(a,b) then raise exception 'decline';end if;
begin perform public.user_social_v3(a,'ask_chat',b);raise exception 'decline cooldown missing';exception when others then if sqlerrm<>'Already requested' then raise;end if;end;
update client_space.chat_invites set sent_at=now()-interval '31 days' where sender=a and recipient=b;
perform public.user_social_v3(a,'ask_chat',b);perform public.user_social_v3(a,'withdraw_chat',b);
if jsonb_array_length(public.user_social_v3(b)->'invites')<>0 then raise exception 'withdraw';end if;
update client_space.chat_invites set sent_at=now()-interval '31 days' where sender=a and recipient=b;
perform public.user_social_v3(a,'ask_chat',b);perform public.user_social_v3(b,'accept_chat',a);
if not client_space.can_chat(a,b) then raise exception 'acceptance';end if;
perform public.user_social_v3(a,'block',b);
if client_space.can_chat(a,b) or client_space.invitable(a,b) then raise exception 'block';end if;
end $$;select 'passed' requests;
rollback;