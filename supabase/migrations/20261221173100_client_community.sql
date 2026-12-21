-- Server only. Never infer grants from a requested role or a checkout.
create schema client_space;
revoke all on schema client_space from public, anon, authenticated;
create table client_space.requests (
 actor uuid references public.profiles on delete cascade, kind text check(kind in ('barber','shop')),
 details text not null check(length(trim(details)) between 3 and 500),
 status text not null default 'pending' check(status in ('pending','under_review','needs_update','rejected','closed')),
 submitted timestamptz default now(), primary key(actor,kind)
);
create table client_space.posts (
 id uuid primary key default gen_random_uuid(), actor uuid not null references public.profiles on delete cascade,
 body text not null check(length(trim(body)) between 1 and 2200), story boolean not null default false,
 created timestamptz not null default now(), hidden boolean not null default false
);
create index on client_space.posts(created desc);
create table client_space.actions (
 actor uuid references public.profiles on delete cascade, post uuid references client_space.posts on delete cascade,
 kind text check(kind in ('like','save','report')), created timestamptz default now(), primary key(actor,post,kind)
);
create table client_space.replies (
 id uuid primary key default gen_random_uuid(), actor uuid not null references public.profiles on delete cascade,
 post uuid not null references client_space.posts on delete cascade, body text not null check(length(trim(body)) between 1 and 500),
 created timestamptz default now()
);
create index on client_space.replies(post,created);
create table client_space.edges (
 actor uuid references public.profiles on delete cascade, target uuid references public.profiles on delete cascade,
 kind text check(kind in ('follow','block','mute')), primary key(actor,target,kind),check(actor<>target)
);
create function client_space.visible(a uuid,b uuid) returns boolean language sql stable set search_path='' as $$
 select not exists(select from client_space.edges where (actor=a and target=b and kind in ('block','mute')) or (actor=b and target=a and kind='block'))
 and not exists(select from public.culture_profile_blocks where active and ((blocker_profile_id=a and blocked_profile_id=b) or (blocker_profile_id=b and blocked_profile_id=a)))
$$;
create function client_space.badges(a uuid) returns jsonb language sql stable set search_path='' as $$
select jsonb_build_object('barber',exists(
 select from public.barbers b where b.profile_id=a and b.app_approval_status='approved' and b.status='active'
 and (select v.verification_status in ('approved','verified') and (v.expiration_date is null or v.expiration_date>=current_date)
 from public.barber_verifications v where v.user_id=a and v.barber_reference=coalesce(b.reference_code,b.id::text)
 order by v.updated_at desc nulls last,v.id desc limit 1)),
 'shop',exists(select from public.shops s where s.owner_profile_id=a and s.app_approval_status='approved'
 and (select v.verification_status in ('approved','verified') from public.shop_verifications v
 where v.user_id=a and v.shop_reference=s.id order by v.updated_at desc nulls last,v.id desc limit 1)))
$$;
create function public.client_community_v1(a uuid, op text default 'read', target_id uuid default null, content text default '')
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
   insert into client_space.posts(actor,body,story) values(a,trim(content),op='story');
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
 'requests',coalesce((select jsonb_object_agg(kind,status) from client_space.requests where actor=a),'{}'),
 'hidden',coalesce((select jsonb_agg(jsonb_build_object('id',target,'kind',kind,'name',coalesce(public_username,'Member'))) from client_space.edges join public.profiles on id=target where actor=a and kind in ('block','mute')),'[]'),
 'posts',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'author',p.actor,'name',coalesce(u.public_username,'Member'),'badges',client_space.badges(p.actor),
 'body',p.body,'story',p.story,'created',p.created,'mine',a=p.actor,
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
revoke all on function public.client_community_v1(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.client_community_v1(uuid,text,uuid,text) to service_role;
