-- Run in a rollback-only transaction on isolated staging.
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); x jsonb;
begin
 if has_function_privilege('authenticated','public.creator_insights_v1(uuid)','execute') or has_function_privilege('anon','public.creator_insights_v1(uuid)','execute') then raise exception 'Unsafe access'; end if;
 insert into public.profiles(id,role,email,full_name) select u,'client_user',u||'@example.invalid','Fixture' from unnest(array[a,b]) u;
 insert into client_space.posts(id,actor,body) values(p,a,'cut');
 insert into client_space.posts(actor,body,created) values(a,'prior',now()-interval '7 days'),(a,'older',now()-interval '30 days'),(b,'private',now());
 insert into client_space.posts(actor,body,hidden,story) values(a,'hidden',true,false),(a,'story',false,true);
 insert into client_space.actions(actor,post,kind) values(a,p,'like'),(b,p,'like'),(b,p,'save');
 insert into client_space.replies(actor,post,body) values(b,p,'reply');
 x:=public.creator_insights_v1(a);
 if not x @> '{"7":{"current":{"posts":1,"likes":1,"saves":1,"comments":1},"previous":{"posts":1},"top":[{"caption":"cut","interactions":3}]},"30":{"current":{"posts":2},"previous":{"posts":1}}}' or x::text like '%private%' then raise exception 'Incorrect insight scope %',x; end if;
 if public.creator_insights_v1(b)::text like '%cut%' then raise exception 'Cross account'; end if;
end $$;
