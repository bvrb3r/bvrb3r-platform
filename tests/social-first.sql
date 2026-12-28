-- Prepend supabase/tests/identity01_adult_fixture.sql inside the same rollback-only staging transaction.
-- Execute only inside a rollback transaction on isolated staging.
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); p uuid; x jsonb; clip_id uuid; initial_clips jsonb;
begin
 if has_function_privilege('authenticated','public.user_social_v3(uuid,text,uuid,text,text,text,uuid,int,text)','execute')
 or has_function_privilege('anon','public.user_social_v3(uuid,text,uuid,text,text,text,uuid,int,text)','execute') then raise exception 'Unsafe permissions'; end if;
 perform pg_temp.qa_adult(a,0,'Test');
 perform pg_temp.qa_adult(b,1,'Member');
 perform public.user_social_v3(a,'draft',null,'#Fade today');
 if public.user_social_v3(b,surface=>'create')->>'draft' is not null then raise exception 'Draft exposed'; end if;
 perform public.user_social_v3(a,'post',null,'#Fade today');
 select id into strict p from client_space.posts where actor=a;
 if public.user_social_v3(a,surface=>'create')->>'draft' is not null then raise exception 'Published draft retained'; end if;
 x:=public.user_social_v3(b,'join',null,'fade',surface=>'topic',term=>'fade');
 if not x->'topics' @> '["fade"]'::jsonb or x->'posts'->0->>'body' is distinct from '#Fade today' then raise exception 'Topic'; end if;
 perform public.user_social_v3(b,'quote',p,'Great work');
 begin
  perform public.user_social_v3(b,'edit',p,'Wrong author');
  raise exception 'Edited another user';
 exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if; end;
 x:=public.user_social_v3(a,'edit',p,'#fade tomorrow',surface=>'discover',term=>'tomorrow');
 if x->'posts'->0->>'body' is distinct from '#fade tomorrow' then raise exception 'Search'; end if;
 initial_clips:=public.user_social_v3(b,surface=>'clips')->'posts';
 perform public.user_social_v3(a,'post',null,'Clip',a||'/'||p||'.mp4');
 select id into strict clip_id from client_space.posts where actor=a and media=a||'/'||p||'.mp4';
 x:=public.user_social_v3(b,surface=>'clips')->'posts';
 -- The staging feed can already contain clips. Require exactly one new
 -- result, belonging to this fixture, and preserve every previous result.
 if jsonb_array_length(x) is distinct from jsonb_array_length(initial_clips)+1
   or (select count(*) from jsonb_array_elements(x) item where item->>'id'=clip_id::text)<>1
   or exists(select item->>'id' from jsonb_array_elements(initial_clips) item
      except select item->>'id' from jsonb_array_elements(x) item)
 then raise exception 'Clips'; end if;
 perform public.user_social_v3(b,'like',p);
 if public.user_social_v3(a,surface=>'studio')->'studio'->>'likes' is distinct from '1' then raise exception 'Analytics'; end if;
 perform public.user_social_v3(b,'dismiss',p);
 if public.user_social_v3(b,surface=>'post',subject=>p)->'posts'<>'[]'::jsonb then raise exception 'Dismiss'; end if;
 perform public.user_social_v3(b,'reset_feed');
 if public.user_social_v3(b,surface=>'profile')->'posts'->0->'quote'->>'body' is distinct from '#fade tomorrow' then raise exception 'Quote'; end if;
 perform public.user_social_v3(b,'report',p);
 if jsonb_array_length(public.social_reports_v1(a))<>0 then raise exception 'Self review'; end if;
 perform public.social_reports_v1(gen_random_uuid(),p,'hide');
 if public.user_social_v3(a,surface=>'post',subject=>p)->'posts'<>'[]' then raise exception 'Hidden item visible';end if;
 perform public.user_social_v3(a,'block',b);
 if public.user_social_v3(b,surface=>'profile')::text like '%tomorrow%' then raise exception 'Blocked quote leaked'; end if;
end $$;
select 'PASS social features' result;
