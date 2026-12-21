create function public.creator_insights_v1(a uuid) returns jsonb
language sql stable security definer set search_path='' as $$
with posts as (
 select id,created,body from client_space.posts where actor=a and not hidden and not story and created>now()-interval '60 days'
), metrics as (
 select p.*, (select count(*) from client_space.actions where post=p.id and actor<>a and kind='like') likes,
 (select count(*) from client_space.actions where post=p.id and actor<>a and kind='save') saves,
 (select count(*) from client_space.replies where post=p.id and actor<>a) comments,
 (select count(*) from client_space.feedback where post=p.id and actor<>a and completed) completions
 from posts p
), periods as (
 select n,now()-make_interval(days=>n) start_at,now() finish from (values(7),(30)) d(n)
), totals as (
 select n,jsonb_build_object('current',snapshot,'previous',prev,'top',leaders) payload
 from periods cross join lateral (
 select jsonb_build_object('posts',count(*),'likes',coalesce(sum(likes),0),'saves',coalesce(sum(saves),0),'comments',coalesce(sum(comments),0),'completions',coalesce(sum(completions),0)) snapshot
 from metrics where created>start_at and created<=finish
 ) c cross join lateral (
 select jsonb_build_object('posts',count(*),'likes',coalesce(sum(likes),0),'saves',coalesce(sum(saves),0),'comments',coalesce(sum(comments),0),'completions',coalesce(sum(completions),0)) prev
 from metrics where created<=start_at and created>start_at-make_interval(days=>n)
 ) b cross join lateral (
 select coalesce(jsonb_agg(t order by interactions desc,created desc,id),'[]') leaders from (
 select id,left(body,80) caption,created,likes+saves+comments interactions from metrics where created>start_at and created<=finish
 order by interactions desc,created desc,id limit 5) t
 ) l
)
select jsonb_object_agg(n,payload) from totals;
$$;
revoke all on function public.creator_insights_v1(uuid) from public,anon,authenticated;
grant execute on function public.creator_insights_v1(uuid) to service_role;
