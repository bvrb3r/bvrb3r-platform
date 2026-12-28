-- Prepend supabase/tests/identity01_adult_fixture.sql inside the same rollback-only staging transaction.
-- Isolated staging only. Wrap in BEGIN and ROLLBACK.
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); p uuid:=gen_random_uuid();
begin
 perform pg_temp.qa_adult(a,0,'A');
 perform pg_temp.qa_adult(b,1,'B');
 insert into client_space.posts(id,actor,body) values(p,a,'sample');
 insert into client_space.edges values(b,a,'follow');
 insert into client_space.actions(actor,post,kind) values(b,p,'save'),(b,p,'like');
 insert into client_space.replies(actor,post,body) values(b,p,'reply');
 insert into client_space.dm(sender,recipient,body) values(b,a,'private');
 if (select revision from social_updates.social_signals where recipient=a) is distinct from 4::bigint then raise exception 'Unexpected signals'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 if exists (select from social_updates.social_signals where recipient=a) then raise exception 'Wrong audience'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 if not exists (select from social_updates.social_signals where recipient=a) then raise exception 'Missing signal'; end if;
 reset role;
end $$;
