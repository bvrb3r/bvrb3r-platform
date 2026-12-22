create or replace function public.community_age_gate(actor_id uuid, birth_date date default null)
returns text language plpgsql security definer set search_path='' as $$
declare allowed boolean;today date:=(now() at time zone 'America/New_York')::date;
begin
 if exists(select from public.account_privacy_lifecycles where profile_id=actor_id and (not profile_visible or status in ('deleted','deactivated','deletion_grace'))) then return 'paused';end if;
 if not exists(select from public.profiles p where p.id=actor_id and p.onboarding_state='active' and p.phone_verified_at is not null) then return 'inactive';end if;
 if birth_date is not null then
  if not isfinite(birth_date) or birth_date>today or birth_date<date '1900-01-01' then raise exception 'Invalid date';end if;
  insert into client_space.adult_access(actor,eligible,source)
    values(actor_id,birth_date<=(today-interval '18 years')::date,'declared') on conflict(actor) do nothing;
 end if;
 select eligible into allowed from client_space.adult_access where actor=actor_id;
 return case when allowed is null then 'required' when allowed then 'eligible' else 'underage' end;
end $$;

CREATE OR REPLACE FUNCTION client_space.reachable(a uuid, b uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select a=b or (not exists(select from public.account_privacy_lifecycles where profile_id=b and (not profile_visible or status in ('deleted','deactivated','deletion_grace'))) and exists(select from client_space.adult_access where actor=b and eligible) and not exists(select from client_space.social_controls where actor=b and closure_requested is not null) and 
 not exists(select from client_space.edges where (actor=a and target=b and kind in ('block','mute')) or (actor=b and target=a and kind='block'))
 and not exists(select from public.culture_profile_blocks where active and ((blocker_profile_id=a and blocked_profile_id=b) or (blocker_profile_id=b and blocked_profile_id=a)))
 and not exists(select from public.culture_profile_mutes where active and muter_profile_id=a and muted_profile_id=b)
 and not exists(select from public.message_user_blocks where (blocker_profile_id=a and blocked_profile_id=b) or (blocker_profile_id=b and blocked_profile_id=a))
 and not exists(select from public.privacy_preferences where profile_id=b and public_profile_visibility in ('private','hidden','off'))
 )
$function$
;

create table client_space.safety_cases(
 id uuid primary key default gen_random_uuid(), reporter uuid not null, member uuid not null,
 kind text not null check(kind in ('post','member','reply','message','invite')), item uuid not null,
 category text not null, evidence text not null, created timestamptz not null default now(),
 status text not null default 'received' check(status in ('received','dismissed','limited','appealed','restored','upheld')),
 reviewer uuid, decision text, appeal text, resolution text, unique(reporter,kind,item), check(reporter<>member)
);
create index safety_subject on client_space.safety_cases(kind,item,status);
create index safety_member on client_space.safety_cases(member,created desc);
create table client_space.safety_staff(actor uuid primary key references public.profiles(id) on delete cascade);
create table client_space.safety_log(id uuid primary key default gen_random_uuid(), ticket uuid references client_space.safety_cases(id), actor uuid, action text, recorded timestamptz default now());
alter table client_space.safety_cases enable row level security;
alter table client_space.safety_staff enable row level security;
alter table client_space.safety_log enable row level security;
revoke all on client_space.safety_cases,client_space.safety_log,client_space.safety_staff from public,anon,authenticated;
create function client_space.limited(k text,i uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from client_space.safety_cases where kind=k and item=i and status in ('limited','appealed','upheld'))
$$;
create function client_space.raise_case(viewer uuid,k text,i uuid,reason text) returns void language plpgsql set search_path='' as $$
declare owner_id uuid; excerpt text; ticket_id uuid;
begin
 if reason not in ('Spam','Harassment','Impersonation','Unsafe content','Other') then raise exception 'Invalid category';end if;
 case k
 when 'member' then select id,concat_ws(' ',public_username,public_bio) into owner_id,excerpt from public.profiles where id=i and client_space.visible(viewer,id);
 when 'invite' then select sender,'Message request' into owner_id,excerpt from client_space.chat_invites where sender=i and recipient=viewer and not closed;
 when 'reply' then select actor,body into owner_id,excerpt from client_space.replies where id=i and client_space.can_open(viewer,post) and client_space.visible(viewer,actor);
 when 'message' then select sender,body into owner_id,excerpt from client_space.dm where recipient=viewer and id=i;
 when 'post' then select actor,body into owner_id,excerpt from client_space.posts where id=i and client_space.can_open(viewer,id);
 else raise exception 'Unknown content';
 end case;
 if owner_id is null or owner_id=viewer then raise exception 'Unavailable';end if;
 insert into client_space.safety_cases(reporter,member,kind,item,category,evidence)
 values(viewer,owner_id,k,i,reason,coalesce(excerpt,'')) on conflict do nothing returning id into ticket_id;
 if ticket_id is not null then insert into client_space.safety_log(ticket,actor,action) values(ticket_id,viewer,'received');end if;
 if k='invite' then update client_space.chat_invites set closed=true where recipient=viewer and sender=i;end if;
end $$;
create function client_space.decide_case(staff uuid,t uuid,outcome text,explanation text) returns void language plpgsql set search_path='' as $$
declare c client_space.safety_cases;
begin
 if not exists(select from client_space.safety_staff where actor=staff) then raise exception 'Staff only';end if;
 select * into strict c from client_space.safety_cases where id=t for update;
 if staff in (c.member,c.reporter) or length(trim(explanation)) not between 5 and 400 then raise exception 'Invalid reviewer or reason';end if;
 if c.status='received' and outcome in ('limited','dismissed') then
   update client_space.safety_cases set reviewer=staff,status=outcome,decision=trim(explanation) where id=t;
 elsif c.status='appealed' and outcome in ('restored','upheld') and staff<>c.reviewer then
   update client_space.safety_cases set status=outcome,resolution=trim(explanation) where id=t;
 else raise exception 'Invalid decision';end if;
 insert into client_space.safety_log(ticket,actor,action) values(t,staff,outcome);
end $$;
revoke all on function client_space.limited(text,uuid),client_space.raise_case(uuid,text,uuid,text),client_space.decide_case(uuid,uuid,text,text) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION client_space.viewable(viewer uuid, item uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select exists(select from client_space.posts p where p.id=item and not client_space.limited('post',p.id) and not client_space.limited('member',p.actor) and not p.hidden and not p.archived
  and (not p.story or p.created>now()-interval '24 hours') and client_space.visible(viewer,p.actor)
  and not exists(select from client_space.actions where post=item and actor=viewer and kind='report')
  and not exists(select from client_space.feedback where post=item and actor=viewer and dismissed))
$function$
;
create or replace function client_space.visible(a uuid,b uuid) returns boolean language sql stable set search_path='' as $$
 select client_space.reachable(a,b) and (a=b or (not client_space.limited('member',b) and (not exists(select from client_space.social_controls where actor=b and locked)
 or exists(select from client_space.edges where actor=a and target=b and kind='follow'))))
$$;
create function public.my_social_export(actor_id uuid) returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('username',p.public_username,'bio',p.public_bio,
 'posts',coalesce((select jsonb_agg(jsonb_build_object('id',id,'caption',body,'descriptions',descriptions,'created',created,'archive',archived)) from client_space.posts where actor=actor_id),'[]'),
 'comments',coalesce((select jsonb_agg(jsonb_build_object('body',body,'created',created)) from client_space.replies where actor=actor_id),'[]'),
 'sent',coalesce((select jsonb_agg(jsonb_build_object('body',body,'created',created)) from client_space.dm where sender=actor_id),'[]'),
 'draft',(select body from client_space.drafts where actor=actor_id))
 from public.profiles p where p.id=actor_id and public.community_age_gate(actor_id)='eligible'
$$;
revoke all on function public.my_social_export(uuid) from public,anon,authenticated;
grant execute on function public.my_social_export(uuid) to service_role;
CREATE OR REPLACE FUNCTION public.user_social_v3(a uuid, op text DEFAULT 'read'::text, target_id uuid DEFAULT NULL::uuid, content text DEFAULT ''::text, media_key text DEFAULT NULL::text, surface text DEFAULT 'home'::text, subject uuid DEFAULT NULL::uuid, page_no integer DEFAULT 0, term text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare descriptions_in text[]:='{}';image_keys text[]:='{}'; token uuid; who uuid; grantset jsonb; payload jsonb;
begin
 if not exists(select from public.profiles where id=a) then raise exception 'Profile required'; end if;
 if public.community_age_gate(a)<>'eligible' then raise exception 'Adult eligibility required';end if;
 grantset:=client_space.badges(a);
 if page_no is null or page_no not between 0 and 10000 then raise exception 'Invalid page'; end if;
 if length(term)>80 then raise exception 'Query too long'; end if;
 if op in ('report_member','report_reply','report_message','report_invite','report') then
   perform client_space.raise_case(a,case when op='report' then 'post' else substr(op,8) end,target_id,coalesce(nullif(content,''),'Other'));
   if op<>'report' then op:='read';end if;
 elsif op='appeal' then
   if length(trim(content)) not between 5 and 400 then raise exception 'Invalid appeal';end if;
   update client_space.safety_cases set appeal=trim(content),status='appealed' where member=a and id=target_id and status='limited';
   if not found then raise exception 'Decision unavailable';end if;
   insert into client_space.safety_log(ticket,actor,action) values(target_id,a,'appealed');
   op:='read';
 end if;
 if op in ('privacy_mode','mention_setting') then
   if content not in ('yes','no') then raise exception 'Invalid setting';end if;
   insert into client_space.social_controls(actor) values(a) on conflict do nothing;
   if op='privacy_mode' then
     update client_space.social_controls set locked=content='yes' where actor=a;
     if content='no' then delete from client_space.follow_requests where recipient=a;end if;
   else
     update client_space.social_controls set mentions=content='yes' where actor=a;
   end if;
   op:='read';
 elsif op='ask_follow' then
   select id into who from public.profiles where lower(public_username)=lower(ltrim(trim(content),'@'));
   if who<>a and client_space.reachable(a,who) and client_space.reachable(who,a)
      and exists(select from client_space.social_controls where actor=who and locked)
      and not exists(select from client_space.edges where actor=a and target=who and kind='follow') then
     insert into client_space.follow_requests(requester,recipient) values(a,who)
     on conflict(requester,recipient) do update set pending=true,sent=now()
     where not client_space.follow_requests.pending and client_space.follow_requests.sent<now()-interval '7 days';
   end if;
   op:='read';
 elsif op in ('approve_follow','deny_follow') then
   update client_space.follow_requests set pending=false,sent=now() where recipient=a and requester=target_id and pending;
   if not found then raise exception 'No request';end if;
   if op='approve_follow' then
     if not(client_space.reachable(a,target_id) and client_space.reachable(target_id,a)) then raise exception 'Unavailable';end if;
     insert into client_space.edges(actor,target,kind) values(target_id,a,'follow') on conflict do nothing;
   end if;
   op:='read';
 elsif op='withdraw_follow' then
   update client_space.follow_requests set pending=false,sent=now()-interval '8 days' where requester=a and recipient=target_id and pending;
   op:='read';
 elsif op='remove_follower' then
   delete from client_space.edges where actor=target_id and target=a and kind='follow';
   delete from client_space.follow_requests where requester=target_id and recipient=a;
   op:='read';
 elsif op='draft' then
   insert into client_space.drafts(actor,body) values(a,content) on conflict(actor) do update set body=excluded.body;
   op:='read';
 elsif op='join' then
   insert into client_space.interests values(a,lower(content)) on conflict do nothing;
   op:='read';
 elsif op='leave' then
   delete from client_space.interests where actor=a and topic=lower(content);
   op:='read';
 elsif op='edit' then
   update client_space.posts set body=trim(content),edited_at=now()
    where id=target_id and actor=a and not hidden and not story;
   if not found then raise exception 'Unavailable'; end if;
   op:='read';
 elsif op in ('dismiss','complete','quote') then
   if not client_space.viewable(a,target_id) then raise exception 'Unavailable'; end if;
   if op='quote' then
     if not exists(select from client_space.posts where id=target_id and original is null and not story) then raise exception 'Original post required'; end if;
     insert into client_space.posts(actor,original,body) values(a,target_id,coalesce(nullif(trim(content),''),'Reposted'));
   else
     insert into client_space.feedback(actor,post,dismissed,completed) values(a,target_id,op='dismiss',op='complete')
      on conflict(actor,post) do update set dismissed=excluded.dismissed or client_space.feedback.dismissed,
        completed=excluded.completed or client_space.feedback.completed;
   end if;
   op:='read';
 elsif op='reset_feed' then
   delete from client_space.dismissed_people where viewer=a;
   delete from client_space.feedback where actor=a;
   delete from client_space.interests where actor=a;
   op:='read';
 end if;
 if op='request_setting' then
   if content not in ('yes','no') then raise exception 'Invalid preference';end if;
   insert into client_space.preferences(actor,inbox,accept_requests) values(a,'mutual',content='yes')
    on conflict(actor) do update set accept_requests=excluded.accept_requests and client_space.preferences.inbox<>'off';
   if content='no' then update client_space.chat_invites set closed=true where recipient=a and not closed;end if;
   op:='read';
 elsif op='ask_chat' then
   perform pg_advisory_xact_lock(hashtext(a::text));
   perform 1 from client_space.preferences where actor=target_id for update;
   if not client_space.invitable(a,target_id) then raise exception 'Unavailable'; end if;
   if (select count(*) from client_space.chat_invites where sender=a and sent_at>now()-interval '24 hours')>=5
    then raise exception 'Request limit';end if;
   insert into client_space.chat_invites(sender,recipient) values(a,target_id)
   on conflict(sender,recipient) do update set sent_at=now(),closed=false where client_space.chat_invites.closed and client_space.chat_invites.sent_at<now()-interval '30 days';
   if not found then raise exception 'Already requested';end if;
   op:='read';
 elsif op in ('accept_chat','decline_chat','withdraw_chat') then
   update client_space.chat_invites set closed=true where not closed and
     ((op='withdraw_chat' and sender=a and recipient=target_id) or (op<>'withdraw_chat' and recipient=a and sender=target_id));
   if not found then raise exception 'Request unavailable';end if;
   if op='accept_chat' then
     if not client_space.invitable(target_id,a) then raise exception 'Request unavailable';end if;
     insert into client_space.edges(actor,target,kind) values(a,target_id,'follow') on conflict do nothing;
   end if;
   op:='read';
 elsif op in ('archive','restore') then
   update client_space.posts set archived=(op='archive') where id=target_id and actor=a and not story and not hidden;
   if not found then raise exception 'Post unavailable'; end if;
   op:='read';
 elsif op='collect' then
   if not client_space.can_open(a,target_id) then raise exception 'Post unavailable';end if;
   update client_space.actions set collection=nullif(trim(content),'') where actor=a and kind='save' and post=target_id;
   if not found then raise exception 'Save this post first'; end if;
   op:='read';
 elsif op in ('rename_collection','remove_collection') then
   if surface<>'saved' or coalesce(term,'')='' or (op='rename_collection' and trim(content)='') then raise exception 'Collection required';end if;
   update client_space.actions set collection=case when op='rename_collection' then trim(content) end
     where actor=a and kind='save' and collection=term;
   if not found then raise exception 'Collection missing';end if;
   op:='read';
 elsif op='hide_person' then
   insert into client_space.dismissed_people values(a,target_id) on conflict do nothing;
   op:='read';
 elsif op='thread' then
   if length(trim(content)) not between 1 and 500 then raise exception 'Invalid reply'; end if;
   insert into client_space.replies(actor,post,body,parent_id)
    select a,r.post,trim(content),r.id from client_space.replies r where r.id=target_id and not client_space.limited('reply',r.id)
      and r.parent_id is null and client_space.visible(a,r.actor) and client_space.can_open(a,r.post);
   if not found then raise exception 'Reply unavailable'; end if;
   op:='read';
 elsif op in ('message','share_post') then
   if not coalesce(client_space.can_chat(a,target_id),false) then raise exception 'Messaging disabled'; end if;
   perform pg_advisory_xact_lock(hashtext(a::text));
   if (select count(*) from client_space.dm where sender=a and created>clock_timestamp()-interval '1 minute')>=30 then raise exception 'Slow down'; end if;
   if op='share_post' then
     if not client_space.can_open(a,content::uuid) or not client_space.can_open(target_id,content::uuid)
       then raise exception 'Post unavailable'; end if;
     insert into client_space.dm(sender,recipient,body,shared_post,has_share)
       values(a,target_id,'Shared a post',content::uuid,true);
   else
     insert into client_space.dm(sender,recipient,body) values(a,target_id,trim(content));
   end if;
   op:='read';
 elsif op='seen' then
   update client_space.dm set seen=clock_timestamp() where recipient=a and sender=target_id and seen is null;
   op:='read';
 elsif op='inbox' then
   insert into client_space.preferences(actor,inbox) values(a,content)
   on conflict(actor) do update set inbox=excluded.inbox,
     accept_requests=client_space.preferences.accept_requests and excluded.inbox<>'off';
   if content='off' then update client_space.chat_invites set closed=true where not closed and (recipient=a or sender=a);end if;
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
   if left(media_key,1)='{' then
     descriptions_in:=array(select jsonb_array_elements_text(media_key::jsonb->'descriptions'));
     token:=(media_key::jsonb->>'token')::uuid;
     image_keys:=array(select jsonb_array_elements_text(media_key::jsonb->'keys'));
     if cardinality(descriptions_in)>cardinality(image_keys) or exists(select from unnest(descriptions_in) t where length(t)>240) or token is null or cardinality(image_keys)>4 or (op='story' and cardinality(image_keys)>1)
       or exists(select from unnest(image_keys) k where k is null or split_part(k,'/',1)<>a::text
         or k !~ '^[a-f0-9-]+/[a-f0-9-]+[.](webp|mp4)$' or (cardinality(image_keys)>1 and k not like '%.webp'))
       then raise exception 'Invalid attachments';end if;
     perform pg_advisory_xact_lock(hashtext(a::text||token::text));
     if exists(select from client_space.posts where actor=a and publish_id=token) then
       return jsonb_build_object('duplicate',true);
     end if;
     media_key:=image_keys[1];
   end if;
   if media_key is not null and (split_part(media_key,'/',1)<>a::text or media_key !~ '^[a-f0-9-]+/[a-f0-9-]+[.](webp|mp4)$') then raise exception 'Invalid media'; end if;
   insert into client_space.posts(actor,body,story,media,photos,publish_id,descriptions)
    values(a,trim(content),op='story',media_key,coalesce(image_keys[2:4],'{}'),token,descriptions_in);
   if op='post' then delete from client_space.drafts where actor=a and body=content; end if;
 elsif op='delete' then
   delete from client_space.posts where id=target_id and actor=a;
 elsif op in ('block','mute','follow','unfollow','unblock','unmute') then
   if op in ('block','mute','unfollow','follow') then
     update client_space.chat_invites set closed=true where not closed and
     ((sender=target_id and recipient=a) or (op<>'follow' and sender=a and recipient=target_id));
   end if;
   if op like 'un%' then delete from client_space.edges where actor=a and target=target_id and kind=substr(op,3);
   else
     if op='follow' and not client_space.visible(a,target_id) then raise exception 'Unavailable'; end if;
     if op='block' then delete from client_space.follow_requests where (requester=a and recipient=target_id) or (recipient=a and requester=target_id);delete from client_space.edges where kind='follow' and ((actor=a and target=target_id) or (actor=target_id and target=a)); end if;
     insert into client_space.edges values(a,target_id,op) on conflict do nothing;
   end if;
 elsif op in ('like','unlike','save','unsave','report','reply') then
   select actor into who from client_space.posts where id=target_id and not hidden and not archived and (not story or created>now()-interval '24 hours');
   if who is null or not client_space.can_open(a,target_id) or not client_space.visible(a,who) then raise exception 'Unavailable'; end if;
   if op='reply' then insert into client_space.replies(actor,post,body) values(a,target_id,trim(content));
   elsif op like 'un%' then delete from client_space.actions where actor=a and post=target_id and kind=substr(op,3);
   else insert into client_space.actions(actor,post,kind) values(a,target_id,op) on conflict do nothing; end if;
 elsif op<>'read' then raise exception 'Unsupported action'; end if;
 select jsonb_build_object(
 'cases',coalesce((select jsonb_agg(to_jsonb(c)) from (
 select id,kind,status,member=a as mine,case when member=a then coalesce(resolution,decision) end as reason
 from client_space.safety_cases where reporter=a or (member=a and status not in ('received','dismissed')) order by created desc limit 50)c),'[]'),
 'locked',exists(select from client_space.social_controls where actor=a and locked),
 'mentionsOn',not exists(select from client_space.social_controls where actor=a and not mentions),
 'followQueue',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'name',u.public_username,'incoming',r.recipient=a) order by r.sent desc)
  from client_space.follow_requests r join public.profiles u on u.id=case when r.recipient=a then r.requester else r.recipient end
  where pending and a in (r.recipient,r.requester) and client_space.reachable(a,u.id) and client_space.reachable(u.id,a)),'[]'),
 'badges',grantset,
 'collections',case when surface='saved' then coalesce((select jsonb_agg(distinct collection order by collection)
 from client_space.actions where actor=a and kind='save' and collection is not null),'[]'::jsonb) end,
 'suggested',case when (surface='discover' or (surface='home' and not exists(select from client_space.posts h where not h.hidden and not h.archived and not h.story and client_space.can_open(a,h.id)))) and page_no=0 and coalesce(term,'')='' then
 coalesce((select jsonb_agg(to_jsonb(person) order by person.matches desc,person.latest desc,person.id) from (
   select u.id,u.public_username as name,max(recent.created) as latest,
     bool_or(exists(select from client_space.interests t where t.actor=a and t.topic=any(client_space.tags(recent.body)))) as matches
   from (select actor,body,created,id,original from client_space.posts where not hidden and not archived and not story and actor<>a
         order by created desc,id limit 180) recent
   join public.profiles u on u.id=recent.actor
   where u.onboarding_state='active' and u.phone_verified_at is not null and u.public_username is not null
     and client_space.can_open(a,recent.id)
     and not exists(select from client_space.edges e where e.actor=a and e.kind='follow' and e.target=u.id)
     and not exists(select from client_space.dismissed_people d where d.viewer=a and d.candidate=u.id)
   group by u.id,u.public_username order by matches desc,latest desc,u.id limit 4
 ) person),'[]') else '[]'::jsonb end,
 'followingList',case when surface='connections' then coalesce((select jsonb_agg(to_jsonb(f)) from (
  select u.id,u.public_username as name from client_space.edges e join public.profiles u on u.id=e.target
  where e.actor=a and e.kind='follow' and client_space.visible(a,e.target) order by u.public_username,u.id limit 51 offset page_no*50) f),'[]') end,
 'draft',case when surface='create' then (select body from client_space.drafts where actor=a) end,
 'topics',coalesce((select jsonb_agg(topic order by topic) from client_space.interests where actor=a),'[]'),
 'popular',case when surface in ('discover','groups','trending') then coalesce((select jsonb_agg(to_jsonb(t)) from (
   select tag,count(*) as total from client_space.posts x cross join lateral unnest(client_space.tags(x.body)) tag
   where x.created>=now()-interval '7 days' and not x.story and client_space.viewable(a,x.id)
   and (x.original is null or client_space.viewable(a,x.original)) group by tag order by total desc,tag limit 20) t),'[]') end,
 'people',case when surface='discover' and length(term)>0 then coalesce((select jsonb_agg(to_jsonb(m)) from (
   select id,public_username as name,client_space.badges(id) as badges from public.profiles u
    where id<>a and client_space.visible(a,id) and strpos(lower(public_username),lower(ltrim(term,'@')))>0
    and length(ltrim(term,'@')) > 0
    and (exists(select from client_space.posts p where p.actor=u.id and not p.story and client_space.viewable(a,p.id))
      or (u.onboarding_state='active' and u.phone_verified_at is not null
        and lower(u.public_username)=lower(ltrim(term,'@'))))
    order by (lower(u.public_username)=lower(ltrim(term,'@'))) desc, public_username limit 20) m),'[]') end,
 'studio',case when surface='studio' then (select jsonb_build_object(
  'posts',count(*),'likes',coalesce(sum((select count(*) from client_space.actions where post=x.id and kind='like' and actor<>a)),0),
  'saves',coalesce(sum((select count(*) from client_space.actions where post=x.id and kind='save' and actor<>a)),0),
  'comments',coalesce(sum((select count(*) from client_space.replies where post=x.id and actor<>a)),0),
  'completions',coalesce(sum((select count(*) from client_space.feedback where post=x.id and completed and actor<>a)),0),
  'followers',(select count(*) from client_space.edges where kind='follow' and target=a))
  from client_space.posts x where x.actor=a and not x.story and not x.hidden and not x.archived) end,
 'acceptRequests',coalesce((select accept_requests from client_space.preferences where actor=a),false),
 'invites',coalesce((select jsonb_agg(to_jsonb(inv)) from (
   select u.id,u.public_username as name from client_space.chat_invites z join public.profiles u on u.id=z.sender
   where z.recipient=a and not client_space.limited('invite',z.sender) and not z.closed and client_space.invitable(z.sender,a) order by z.sent_at desc limit 50) inv),'[]'),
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
   select id,created,body,sender=a as mine,seen is not null as seen,has_share as shared,
     case when has_share and client_space.can_open(a,shared_post) then shared_post end as link
     from client_space.dm
   where ((sender=a and recipient=subject) or (sender=subject and recipient=a)) and not client_space.limited('message',id)
   order by created desc limit 50 offset page_no*50) d),'[]') else '[]'::jsonb end,
 'person',(select jsonb_build_object('id',u.id,'name',coalesce(u.public_username,'Member'),'bio',u.public_bio,
   'mine',u.id=a,'city',u.public_city,'badges',client_space.badges(u.id),'chat',client_space.can_chat(a,u.id),
   'invite',case when client_space.invitable(a,u.id) then
    case when exists(select from client_space.chat_invites where sender=a and recipient=u.id and not closed) then 'pending'
    when not exists(select from client_space.chat_invites where sender=a and recipient=u.id and sent_at>=now()-interval '30 days') then 'allowed' end end,
   'following',exists(select from client_space.edges where actor=a and target=u.id and kind='follow'),
   'followsYou',exists(select from client_space.edges where actor=u.id and target=a and kind='follow'),
   'barberId',(select coalesce(b.reference_code,b.id::text) from public.barbers b where b.profile_id=u.id and b.is_bookable and b.is_discoverable and b.app_approval_status='approved' and b.status='active'
     and (select v.verification_status in ('approved','verified') and (v.expiration_date is null or v.expiration_date>=current_date) from public.barber_verifications v where v.user_id=u.id and v.barber_reference=coalesce(b.reference_code,b.id::text) order by v.updated_at desc nulls last,v.id desc limit 1) limit 1),
   'shops',coalesce((select jsonb_agg(jsonb_build_object('name',s.name,'city',s.city)) from public.shops s where s.owner_profile_id=u.id and s.app_approval_status='approved'
     and (select v.verification_status in ('approved','verified') from public.shop_verifications v where v.user_id=u.id and v.shop_reference=s.id order by v.updated_at desc nulls last,v.id desc limit 1)),'[]'))
  from public.profiles u where u.id=case when surface in ('chat','member') then subject else a end and client_space.visible(a,u.id)
   and (u.id=a or u.public_username is not null or exists(select from client_space.posts where actor=u.id and not hidden and not archived and (not story or created>now()-interval '24 hours')) or exists(select from client_space.edges where actor=u.id and target=a and kind='follow'))),
 'followers',coalesce((select jsonb_agg(to_jsonb(f)) from (
   select u.id,coalesce(u.public_username,'Member') as name from client_space.edges e join public.profiles u on u.id=e.actor
   where e.target=a and e.kind='follow' and client_space.reachable(a,e.actor) order by u.public_username,u.id limit 51 offset (case when surface='followers' then page_no*50 else 0 end)) f),'[]'),
 'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.created desc) from (
   select p.id, x.kind, x.created, coalesce(u.public_username,'Member') as name, left(p.body,80) as preview
   from (select actor,post,created,kind from client_space.actions where kind='like'
     union all select actor,post,created,'reply' from client_space.replies where not client_space.limited('reply',id)) x
   join client_space.posts p on p.id=x.post join public.profiles u on u.id=x.actor
   where p.actor=a and x.actor<>a and client_space.visible(a,x.actor) and client_space.can_open(a,p.id) and (not p.story or p.created>now()-interval '24 hours')
   union all
   select p.id,'mention',m.created,u.public_username,left(p.body,80) from client_space.mentions m
   join public.profiles u on u.id=m.author join client_space.posts p on p.id=m.post
   where m.recipient=a and not client_space.limited('reply',m.source_id) and client_space.visible(a,m.author) and client_space.can_open(a,p.id)
    and not exists(select from client_space.social_controls where actor=a and not mentions)
    and (m.source_id=p.id or p.actor<>a)
   order by 3 desc limit 40) e),'[]'),
 'requests',coalesce((select jsonb_object_agg(kind,status) from client_space.requests where actor=a),'{}'),
 'hidden',coalesce((select jsonb_agg(jsonb_build_object('id',target,'kind',kind,'name',coalesce(public_username,'Member'))) from client_space.edges join public.profiles on id=target where actor=a and kind in ('block','mute')),'[]'),
 'posts',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'author',p.actor,'name',coalesce(u.public_username,'Member'),'badges',client_space.badges(p.actor),
 'edited',p.edited_at,'quote',(select jsonb_build_object('id',orig.id,'name',coalesce(author.public_username,'Member'),'body',orig.body)
 from client_space.posts orig join public.profiles author on author.id=orig.actor where orig.id=p.original and client_space.viewable(a,orig.id)),
 'city',u.public_city,'media',p.media,'photos',p.photos,'descriptions',p.descriptions,'body',p.body,'story',p.story,'created',p.created,'mine',a=p.actor,
 'following',exists(select from client_space.edges where actor=a and target=p.actor and kind='follow'),
 'likes',(select count(*) from client_space.actions where post=p.id and kind='like' and client_space.visible(a,actor)),
 'liked',exists(select from client_space.actions where post=p.id and actor=a and kind='like'),
 'archived',p.archived,'collection',(select collection from client_space.actions where post=p.id and actor=a and kind='save'),
 'saved',exists(select from client_space.actions where post=p.id and actor=a and kind='save'),
 'replies',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'parent',c.parent_id,'mine',c.actor=a,'removable',c.actor=a or p.actor=a,'name',coalesce(r.public_username,'Member'),'body',c.body) order by coalesce(parent.created,c.created),coalesce(c.parent_id,c.id),c.parent_id nulls first,c.created,c.id)
 from client_space.replies c join public.profiles r on r.id=c.actor
 left join client_space.replies parent on parent.id=c.parent_id
 where c.post=p.id and not client_space.limited('reply',c.id) and not client_space.limited('reply',c.parent_id) and client_space.visible(a,c.actor)
 and (c.parent_id is null or client_space.visible(a,parent.actor))),'[]')) order by p.priority desc,p.created desc,p.id)
 from (select x.*,case
 when surface='trending' then (select count(*) from client_space.actions where post=x.id and kind='like')+(select count(*) from client_space.replies where post=x.id)
 when surface in ('home','clips') then extract(epoch from x.created)/3600
 +case when exists(select from client_space.edges where actor=a and target=x.actor and kind='follow') then 8 else 0 end
 +case when exists(select from client_space.interests where actor=a and topic=any(client_space.tags(x.body))) then 12 else 0 end
 +case when exists(select from client_space.feedback f join client_space.posts prev on prev.id=f.post where f.actor=a and f.completed and prev.actor=x.actor) then 3 else 0 end
 +case when exists(select from client_space.actions f join client_space.posts prev on prev.id=f.post where f.actor=a and f.kind in ('like','save') and prev.actor=x.actor) then 4 else 0 end
 else 0 end as priority from client_space.posts x where not client_space.limited('post',x.id) and not hidden and (case when surface='archive' then x.archived and x.actor=a else not x.archived end) and (not story or created>now()-interval '24 hours')
 and client_space.visible(a,x.actor) and not exists(select from client_space.actions where actor=a and post=x.id and kind='report')
 and (x.original is null or client_space.viewable(a,x.original))
 and not exists(select from client_space.feedback where actor=a and post=x.id and dismissed)
 and case surface
  when 'connections' then false
  when 'followers' then false
  when 'clips' then not x.story and x.media like '%.mp4'
  when 'trending' then not x.story and x.created>=now()-interval '7 days'
  when 'topic' then not x.story and lower(term)=any(client_space.tags(x.body))
  when 'discover' then not x.story and (strpos(lower(x.body),lower(term))>0 or exists(select from public.profiles pr where pr.id=x.actor and strpos(lower(pr.public_username),lower(ltrim(term,'@')))>0))
  when 'saved' then exists(select from client_space.actions where actor=a and post=x.id and kind='save' and (coalesce(term,'')='' or collection=term))
  when 'profile' then x.actor=a
  when 'member' then x.actor=subject
  when 'post' then x.id=subject
  when 'following' then exists(select from client_space.edges where actor=a and target=x.actor and kind='follow')
  when 'nearby' then exists(select from public.profiles viewer join public.profiles author on lower(author.public_city)=lower(viewer.public_city)
   where viewer.id=a and author.id=x.actor and trim(viewer.public_city)<>'' and lower(viewer.public_state)=lower(author.public_state))
  else true end
 order by priority desc,x.created desc,x.id limit 30 offset (page_no*30)) p join public.profiles u on u.id=p.actor),'[]')) into payload;
 return payload;
end $function$
;
