-- Store only an opaque, expiring receipt for an adult declaration.
create table client_space.signup_age_receipts (
  id uuid primary key default gen_random_uuid(),
  issued_at timestamptz not null default clock_timestamp(),
  provider text not null check(provider in ('email','google','apple'))
);
create index signup_age_receipts_expiry on client_space.signup_age_receipts(issued_at);
alter table client_space.signup_age_receipts enable row level security;
revoke all on client_space.signup_age_receipts from public, anon, authenticated;

create function public.issue_signup_age_receipt(born date, method text)
returns uuid language plpgsql security definer set search_path='' as $$
declare today date := (now() at time zone 'America/New_York')::date; receipt uuid;
begin
  if born is null or not isfinite(born) or born < date '1900-01-01'
     or born > (today - interval '18 years')::date then return null;end if;
  delete from client_space.signup_age_receipts where issued_at < now() - interval '24 hours';
  insert into client_space.signup_age_receipts(provider) values(method) returning id into receipt;
  return receipt;
end $$;

create function public.finish_signup_age(actor_id uuid, oauth_receipt uuid default null)
returns text language plpgsql security definer set search_path='' as $$
declare current_status text;
begin
  current_status:=public.community_age_gate(actor_id);
  if current_status<>'required' then return current_status;end if;
  -- Only consume for the newly registered identity after both contact checks.
  delete from client_space.signup_age_receipts r using auth.users u
    where u.id=actor_id and u.email_confirmed_at is not null
      and r.issued_at >= now()-interval '24 hours'
      and u.created_at between r.issued_at and r.issued_at+interval '30 minutes'
      and ((r.provider='email' and r.id::text=u.raw_user_meta_data->>'signup_age_receipt')
        or (r.provider in ('google','apple') and r.id=oauth_receipt and r.provider=u.raw_app_meta_data->>'provider'));
  if found then
    insert into client_space.adult_access(actor,eligible,source) values(actor_id,true,'declared')
      on conflict(actor) do nothing;
  end if;
  return public.community_age_gate(actor_id);
end $$;
revoke all on function public.issue_signup_age_receipt(date,text),public.finish_signup_age(uuid,uuid) from public,anon,authenticated;
grant execute on function public.issue_signup_age_receipt(date,text),public.finish_signup_age(uuid,uuid) to service_role;