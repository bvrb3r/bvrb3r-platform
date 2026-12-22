create function client_space.signal_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare dst uuid;
begin
 if tg_table_name='safety_cases' then
  dst:=new.reporter;
  if new.status in ('limited','restored','upheld') then
   insert into social_updates.social_signals(recipient) values(new.member)
    on conflict(recipient) do update set revision=social_updates.social_signals.revision+1;
  end if;
 else dst:=new.recipient;
 end if;
 insert into social_updates.social_signals(recipient) values(dst)
  on conflict(recipient) do update set revision=social_updates.social_signals.revision+1;
 return new;
exception when others then
 raise warning 'Notification refresh deferred (%)',sqlstate;return new;
end $$;
revoke all on function client_space.signal_notice() from public,anon,authenticated;
create trigger mention_notice after insert on client_space.mentions for each row execute function client_space.signal_notice();
create trigger request_notice after insert or update of pending on client_space.follow_requests for each row execute function client_space.signal_notice();
create trigger case_notice after update of status on client_space.safety_cases for each row execute function client_space.signal_notice();

create table client_space.media_cleanup(
 owner_id uuid not null, object_key text primary key, enqueued timestamptz default now(),
 check(split_part(object_key,'/',1)=owner_id::text and object_key ~ '^[0-9a-f-]+/[0-9a-f-]+[.](webp|mp4)$')
);
alter table client_space.media_cleanup enable row level security;
revoke all on client_space.media_cleanup from public,anon,authenticated;
create function client_space.enqueue_post_files() returns trigger language plpgsql set search_path='' as $$
begin
 insert into client_space.media_cleanup(owner_id,object_key)
 select old.actor,k from unnest(array_prepend(old.media,old.photos)) k where k is not null and split_part(k,'/',1)=old.actor::text
 and k ~ '^[0-9a-f-]+/[0-9a-f-]+[.](webp|mp4)$' on conflict do nothing;
 return old;
end $$;
revoke all on function client_space.enqueue_post_files() from public,anon,authenticated;
create trigger cleanup_media after delete on client_space.posts for each row execute function client_space.enqueue_post_files();
create function public.social_media_cleanup(actor_id uuid,removed text[] default '{}') returns text[]
 language plpgsql security definer set search_path='' as $$
begin
 delete from client_space.media_cleanup where owner_id=actor_id and object_key=any(removed);
 return array(select object_key from client_space.media_cleanup q where q.owner_id=actor_id
 and not exists(select from client_space.posts p where p.media=q.object_key or q.object_key=any(p.photos)) order by enqueued limit 16);
end $$;
revoke all on function public.social_media_cleanup(uuid,text[]) from public,anon,authenticated;
grant execute on function public.social_media_cleanup(uuid,text[]) to service_role;
