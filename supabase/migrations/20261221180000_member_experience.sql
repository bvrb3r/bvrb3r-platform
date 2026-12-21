create table client_space.dm (
 id uuid primary key default gen_random_uuid(),
 sender uuid not null references public.profiles on delete cascade,
 recipient uuid not null references public.profiles on delete cascade,
 body text not null check(length(trim(body)) between 1 and 1500),
 created timestamptz not null default clock_timestamp(),
 seen timestamptz, check(sender<>recipient)
);
create index on client_space.dm(sender,recipient,created desc);
create index on client_space.dm(recipient,created desc);
create table client_space.preferences (
 actor uuid primary key references public.profiles on delete cascade,
 inbox text not null default 'mutual' check(inbox in ('mutual','off')),
 read_through timestamptz
);
create or replace function client_space.visible(a uuid,b uuid) returns boolean language sql stable set search_path='' as $$
 select a=b or (
 not exists(select from client_space.edges where (actor=a and target=b and kind in ('block','mute')) or (actor=b and target=a and kind='block'))
 and not exists(select from public.culture_profile_blocks where active and ((blocker_profile_id=a and blocked_profile_id=b) or (blocker_profile_id=b and blocked_profile_id=a)))
 and not exists(select from public.culture_profile_mutes where active and muter_profile_id=a and muted_profile_id=b)
 and not exists(select from public.message_user_blocks where (blocker_profile_id=a and blocked_profile_id=b) or (blocker_profile_id=b and blocked_profile_id=a))
 and not exists(select from public.privacy_preferences where profile_id=b and public_profile_visibility in ('private','hidden','off'))
 )
$$;
create function client_space.can_chat(a uuid,b uuid) returns boolean language sql stable set search_path='' as $$
 select a<>b and client_space.visible(a,b) and client_space.visible(b,a)
 and not exists(select from client_space.preferences where actor in (a,b) and inbox='off')
 and exists(select from client_space.edges where actor=a and target=b and kind='follow')
 and exists(select from client_space.edges where actor=b and target=a and kind='follow')
$$;
create function public.client_community_v2(a uuid, op text default 'read', target_id uuid default null, content text default '', media_key text default null, surface text default 'home', subject uuid default null, page_no int default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid; grantset jsonb; payload jsonb;
begin
 if not exists(select from public.profiles where id=a) then raise exception 'Profile required'; end if;
 grantset:=client_space.badges(a);
 if page_no is null or page_no not between 0 and 10000 then raise exception 'Invalid page'; end if;
 if op='message' then
   if not coalesce(client_space.can_chat(a,target_id),false) then raise exception 'Messaging disabled'; end if;
   perform pg_advisory_xact_lock(hashtext(a::text));
   if (select count(*) from client_space.dm where sender=a and created>clock_timestamp()-interval '1 minute')>=30 then raise exception 'Slow down'; end if;
   insert into client_space.dm(sender,recipient,body) values(a,target_id,trim(content));
   op:='read';
 elsif op='seen' then
   update client_space.dm set seen=clock_timestamp() where recipient=a and sender=target_id and seen is null;
   op:='read';
 elsif op='inbox' then
   insert into client_space.preferences(actor,inbox) values(a,content)
   on conflict(actor) do update set inbox=excluded.inbox;
   op:='read';
 elsif op='clear_alerts' then
   insert into client_space.preferences(actor,read_through) values(a,clock_timestamp())
   on conflict(actor) do update set read_through=excluded.read_through;
   op:='read';
 elsif op='bio' then
   if length(content)>160 then raise exception 'Biography too long'; end if;
   update public.profiles set public_bio=nullif(trim(content),'') where id=a;
   op:='read';
 elsif op='remove_reply' then
   delete from client_space.replies r where r.id=target_id and (r.actor=a or exists(select from client_space.posts where id=r.post and actor=a));
   op:='read';
 end if;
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
 'inbox',coalesce((select inbox from client_space.preferences where actor=a),'mutual'),
 'readThrough',(select read_through from client_space.preferences where actor=a),
 'unread',(select count(*) from client_space.dm where recipient=a and seen is null and client_space.visible(a,sender)),
 'contacts',coalesce((select jsonb_agg(to_jsonb(c)) from (
   select u.id,coalesce(u.public_username,'Member') as name,
     (select count(*) from client_space.dm where recipient=a and sender=u.id and seen is null) as unread
   from client_space.edges e join public.profiles u on u.id=e.target
   where e.actor=a and e.kind='follow' and client_space.can_chat(a,u.id)
   order by unread desc,u.public_username,u.id limit 100) c),'[]'),
 'messages',case when surface='chat' and client_space.can_chat(a,subject) then coalesce((select jsonb_agg(to_jsonb(d) order by created) from (
   select id,created,body,sender=a as mine,seen is not null as seen from client_space.dm
   where (sender=a and recipient=subject) or (sender=subject and recipient=a)
   order by created desc limit 50 offset page_no*50) d),'[]') else '[]'::jsonb end,
 'person',(select jsonb_build_object('id',u.id,'name',coalesce(u.public_username,'Member'),'bio',u.public_bio,
   'mine',u.id=a,'city',u.public_city,'badges',client_space.badges(u.id),'chat',client_space.can_chat(a,u.id),
   'following',exists(select from client_space.edges where actor=a and target=u.id and kind='follow'),
   'followsYou',exists(select from client_space.edges where actor=u.id and target=a and kind='follow'),
   'barberId',(select coalesce(b.reference_code,b.id::text) from public.barbers b where b.profile_id=u.id and b.is_bookable and b.is_discoverable and b.app_approval_status='approved' and b.status='active'
     and (select v.verification_status in ('approved','verified') and (v.expiration_date is null or v.expiration_date>=current_date) from public.barber_verifications v where v.user_id=u.id and v.barber_reference=coalesce(b.reference_code,b.id::text) order by v.updated_at desc nulls last,v.id desc limit 1) limit 1),
   'shops',coalesce((select jsonb_agg(jsonb_build_object('name',s.name,'city',s.city)) from public.shops s where s.owner_profile_id=u.id and s.app_approval_status='approved'
     and (select v.verification_status in ('approved','verified') from public.shop_verifications v where v.user_id=u.id and v.shop_reference=s.id order by v.updated_at desc nulls last,v.id desc limit 1)),'[]'))
  from public.profiles u where u.id=case when surface in ('chat','member') then subject else a end and client_space.visible(a,u.id)
   and (u.id=a or u.public_username is not null or exists(select from client_space.posts where actor=u.id and not hidden and (not story or created>now()-interval '24 hours')) or exists(select from client_space.edges where actor=u.id and target=a and kind='follow'))),
 'followers',coalesce((select jsonb_agg(to_jsonb(f)) from (
   select u.id,coalesce(u.public_username,'Member') as name from client_space.edges e join public.profiles u on u.id=e.actor
   where e.target=a and e.kind='follow' and client_space.visible(a,e.actor) order by u.public_username,u.id limit 100) f),'[]'),
 'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.created desc) from (
   select p.id, x.kind, x.created, coalesce(u.public_username,'Member') as name, left(p.body,80) as preview
   from (select actor,post,created,kind from client_space.actions where kind='like'
     union all select actor,post,created,'reply' from client_space.replies) x
   join client_space.posts p on p.id=x.post join public.profiles u on u.id=x.actor
   where p.actor=a and x.actor<>a and client_space.visible(a,x.actor) and not p.hidden and (not p.story or p.created>now()-interval '24 hours')
   order by x.created desc limit 40) e),'[]'),
 'requests',coalesce((select jsonb_object_agg(kind,status) from client_space.requests where actor=a),'{}'),
 'hidden',coalesce((select jsonb_agg(jsonb_build_object('id',target,'kind',kind,'name',coalesce(public_username,'Member'))) from client_space.edges join public.profiles on id=target where actor=a and kind in ('block','mute')),'[]'),
 'posts',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'author',p.actor,'name',coalesce(u.public_username,'Member'),'badges',client_space.badges(p.actor),
 'city',u.public_city,'media',p.media,'body',p.body,'story',p.story,'created',p.created,'mine',a=p.actor,
 'following',exists(select from client_space.edges where actor=a and target=p.actor and kind='follow'),
 'likes',(select count(*) from client_space.actions where post=p.id and kind='like' and client_space.visible(a,actor)),
 'liked',exists(select from client_space.actions where post=p.id and actor=a and kind='like'),
 'saved',exists(select from client_space.actions where post=p.id and actor=a and kind='save'),
 'replies',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'removable',c.actor=a or p.actor=a,'name',coalesce(r.public_username,'Member'),'body',c.body) order by c.created)
 from client_space.replies c join public.profiles r on r.id=c.actor where c.post=p.id and client_space.visible(a,c.actor)),'[]')) order by p.created desc,p.id)
 from (select * from client_space.posts x where not hidden and (not story or created>now()-interval '24 hours')
 and client_space.visible(a,x.actor) and not exists(select from client_space.actions where actor=a and post=x.id and kind='report')
 and case surface
  when 'saved' then exists(select from client_space.actions where actor=a and post=x.id and kind='save')
  when 'profile' then x.actor=a
  when 'member' then x.actor=subject
  when 'post' then x.id=subject
  when 'following' then exists(select from client_space.edges where actor=a and target=x.actor and kind='follow')
  when 'nearby' then exists(select from public.profiles viewer join public.profiles author on lower(author.public_city)=lower(viewer.public_city)
   where viewer.id=a and author.id=x.actor and trim(viewer.public_city)<>'' and lower(viewer.public_state)=lower(author.public_state))
  else true end
 order by x.created desc,x.id limit 30 offset (page_no*30)) p join public.profiles u on u.id=p.actor),'[]')) into payload;
 return payload;
end $$;
revoke all on function public.client_community_v2(uuid,text,uuid,text,text,text,uuid,int) from public,anon,authenticated;
grant execute on function public.client_community_v2(uuid,text,uuid,text,text,text,uuid,int) to service_role;
