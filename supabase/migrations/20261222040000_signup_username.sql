create or replace function public.signup_username_available(p_name text)
returns boolean language sql stable set search_path = '' as $$
  select not exists (select from public.public_usernames where lower(username) = lower(p_name))
     and not exists (select from public.profiles where lower(public_username) = lower(p_name))
     and not exists (select from public.shops where lower(public_username) = lower(p_name))
     and not exists (select from public.barber_profiles where lower(username) = lower(p_name))
$$;

create or replace function public.save_user_handle(p_actor uuid, p_name text, p_previous text default null)
returns void language plpgsql set search_path = '' as $$
declare
  handle text := lower(btrim(p_name));
  current_handle text;
begin
  select public_username into strict current_handle from public.profiles where id = p_actor for update;
  if current_handle is distinct from p_previous then
    raise exception 'stale_username' using errcode = '22023';
  end if;
  if current_handle = handle then return; end if;
  if not public.signup_username_available(handle) then
    raise exception 'username_taken' using errcode = '23505';
  end if;
  perform public.claim_public_username('client', p_actor::text, handle, p_actor, case when current_handle is null then 'signup' else 'profile_studio' end);
  update public.profiles set public_username = handle where id = p_actor;
end
$$;

create or replace function public.set_signup_username()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.save_user_handle(new.id, new.raw_user_meta_data->>'signup_username');
  return new;
end
$$;
revoke all on function public.set_signup_username() from public, anon, authenticated;
revoke all on function public.signup_username_available(text), public.save_user_handle(uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.signup_username_available(text), public.save_user_handle(uuid,text,text)
  to service_role;

-- Runs after on_auth_user_created. Preserve older clients and provider signups without this field.
create trigger on_auth_user_username after insert on auth.users
  for each row when (new.raw_user_meta_data ? 'signup_username')
  execute function public.set_signup_username();
