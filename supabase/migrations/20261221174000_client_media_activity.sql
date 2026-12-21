insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('client-community','client-community',false,10485760,array['image/webp','video/mp4']);
alter table client_space.posts add column media text;
drop function public.client_community_v1(uuid,text,uuid,text);
create function public.client_community_v1(a uuid, op text default 'read', target_id uuid default null, content text default '', media_key text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid; grantset jsonb; payload jsonb;
begin
 if not exists(select from public.profiles where id=a) then raise exception 'Profile required'; end if;
 grantset:=client_space.badges(a);
 if op='apply' then
   if coalesce((grantset->>split_part(content,':',1))::boolean,false) then raise exception 'Already approved'; end if;
   insert into client_space.requests(actor,kind,details) values(a,split_part(content,':',1),substr(content,strpos(content,':')+1))
   on conflict(actor,kind) do update set details=excluded.details,status='pending',submitted=now()
   where client_space.requests.status in ('needs_update','rejected');
 elsif op in ('post','story') then
   if media_key is not null and (split_part(media_key,'/',1)<>a::text or media_key !~ '^[a-f0-9-]+/[a-f0-9-]+[.](webp|mp4)$') then raise exception 'Invalid media'; end if;
   insert into client_space.posts(actor,body,story,media) values(a,trim(content),op='story',media_key);
 elsif op='delete' then
   delete from client_space.posts where id=target_id and actor=a;
 elsif op in ('block','mute','follow','unfollow','unblock','unmute') then
   if op like 'un%' then delete from client_space.edges where actor=a and target=target_id and kind=substr(op,3);
   else
     if op='follow' and not client_space.visible(a,target_id) then raise exception 'Unavailable'; end if;
     if op='block' then delete from client_space.edges where kind='follow' and ((actor=a and target=target_id) or (actor=target_id and target=a)); end if;
     insert into client_space.edges values(a,target_id,op) on conflict do nothing;
   end if;
 elsif op in ('like','unlike','save','unsave','report','reply') then
   select actor into who from client_space.posts where id=target_id and not hidden and (not story or created>now()-interval '24 hours');
   if who is null or not client_space.visible(a,who) then raise exception 'Unavailable'; end if;
   if op='reply' then insert into client_space.replies(actor,post,body) values(a,target_id,trim(content));
   elsif op like 'un%' then delete from client_space.actions where actor=a and post=target_id and kind=substr(op,3);
   else insert into client_space.actions(actor,post,kind) values(a,target_id,op) on conflict do nothing; end if;
 elsif op<>'read' then raise exception 'Unsupported action'; end if;
 select jsonb_build_object('badges',grantset,
 'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.created desc) from (
   select x.kind, x.created, coalesce(u.public_username,'Member') as name, left(p.body,80) as preview
   from (select actor,post,created,kind from client_space.actions where kind='like'
     union all select actor,post,created,'reply' from client_space.replies) x
   join client_space.posts p on p.id=x.post join public.profiles u on u.id=x.actor
   where p.actor=a and x.actor<>a and client_space.visible(a,x.actor) and not p.hidden and (not p.story or p.created>now()-interval '24 hours')
   order by x.created desc limit 40) e),'[]'),
 'requests',coalesce((select jsonb_object_agg(kind,status) from client_space.requests where actor=a),'{}'),
 'hidden',coalesce((select jsonb_agg(jsonb_build_object('id',target,'kind',kind,'name',coalesce(public_username,'Member'))) from client_space.edges join public.profiles on id=target where actor=a and kind in ('block','mute')),'[]'),
 'posts',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'author',p.actor,'name',coalesce(u.public_username,'Member'),'badges',client_space.badges(p.actor),
 'media',p.media,'body',p.body,'story',p.story,'created',p.created,'mine',a=p.actor,
 'following',exists(select from client_space.edges where actor=a and target=p.actor and kind='follow'),
 'likes',(select count(*) from client_space.actions where post=p.id and kind='like' and client_space.visible(a,actor)),
 'liked',exists(select from client_space.actions where post=p.id and actor=a and kind='like'),
 'saved',exists(select from client_space.actions where post=p.id and actor=a and kind='save'),
 'replies',coalesce((select jsonb_agg(jsonb_build_object('name',coalesce(r.public_username,'Member'),'body',c.body) order by c.created)
 from client_space.replies c join public.profiles r on r.id=c.actor where c.post=p.id and client_space.visible(a,c.actor)),'[]')) order by p.created desc)
 from (select * from client_space.posts x where not hidden and (not story or created>now()-interval '24 hours')
 and client_space.visible(a,x.actor) and not exists(select from client_space.actions where actor=a and post=x.id and kind='report')
 order by created desc limit 60) p join public.profiles u on u.id=p.actor),'[]')) into payload;
 return payload;
end $$;
revoke all on function public.client_community_v1(uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.client_community_v1(uuid,text,uuid,text,text) to service_role;
