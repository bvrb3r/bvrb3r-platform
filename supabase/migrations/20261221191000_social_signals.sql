-- Private invalidations only. Actual content always goes through the authorized API.
create schema social_updates;
revoke all on schema social_updates from public,anon;
grant usage on schema social_updates to authenticated;
create table social_updates.social_signals (
 id uuid primary key default gen_random_uuid(),
 recipient uuid unique not null references public.profiles(id) on delete cascade,
 revision bigint not null default 1
);
alter table social_updates.social_signals enable row level security;
revoke all on social_updates.social_signals from public, anon, authenticated;
grant select on social_updates.social_signals to authenticated;
create policy social_signal_read on social_updates.social_signals for select to authenticated
using (recipient = (select auth.uid()));
alter publication supabase_realtime add table social_updates.social_signals;

create function client_space.signal_social() returns trigger
language plpgsql security definer set search_path='' as $$
declare destination uuid;
begin
 if tg_table_name='dm' then
   destination:=new.recipient;
 elsif tg_table_name='edges' then
   if new.kind<>'follow' then return new; end if;
   destination:=new.target;
 else
   if tg_table_name='actions' then
     if new.kind<>'like' then return new; end if;
   end if;
   select actor into destination from client_space.posts where id=new.post and not hidden;
 end if;
 if destination is null then return new; end if;
 if tg_table_name<>'dm' then
   if destination=new.actor or not client_space.visible(destination,new.actor) then return new; end if;
 end if;
 begin
   insert into social_updates.social_signals(recipient) values(destination)
   on conflict(recipient) do update set revision=social_updates.social_signals.revision+1;
 exception when others then
   raise warning 'Social signal unavailable, relying on periodic refresh (%).',sqlstate;
 end;
 return new;
end $$;
revoke all on function client_space.signal_social() from public,anon,authenticated;
create trigger social_dm after insert on client_space.dm for each row execute function client_space.signal_social();
create trigger social_action after insert on client_space.actions for each row execute function client_space.signal_social();
create trigger social_follow after insert on client_space.edges for each row execute function client_space.signal_social();
create trigger social_reply after insert on client_space.replies for each row execute function client_space.signal_social();
