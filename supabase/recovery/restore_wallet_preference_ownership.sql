set local lock_timeout = '350ms';
set local statement_timeout = '3s';
lock table public.client_preferences in access exclusive mode nowait;
alter table public.client_preferences
  add column provider_customer_ref text,
  add column default_payment_method_ref text,
  add column client_id uuid references public.clients(id) on delete set null,
  add column default_payment_method_id uuid references public.payment_methods(id) on delete set null;
create index client_preferences_payment_defaults_idx on public.client_preferences(provider_customer_ref,default_payment_method_ref);
create index client_preferences_client_id_idx on public.client_preferences(client_id) where client_id is not null;
create index client_preferences_default_payment_method_id_idx on public.client_preferences(default_payment_method_id) where default_payment_method_id is not null;
revoke insert, update on public.client_preferences from anon, authenticated;
grant insert (client_reference, client_email, favorite_shop_reference, preferred_location_reference, preferred_style_tag_ids, prefers_instant_booking, updated_at, created_at, preferred_city, preferred_state, preferred_postal_code), update (client_email, favorite_shop_reference, preferred_location_reference, preferred_style_tag_ids, prefers_instant_booking, updated_at, created_at, preferred_city, preferred_state, preferred_postal_code) on public.client_preferences to anon, authenticated;
-- Keep references server-owned. Restrict wallet-bearing rows to the linked profile.
create policy wallet_profile_guard on public.client_preferences as restrictive
for all to anon, authenticated
using (client_id is null or exists (select 1 from public.clients c where c.id=client_preferences.client_id and c.reference_code=client_preferences.client_reference and c.profile_id=(select auth.uid())))
with check (client_id is null or exists (select 1 from public.clients c where c.id=client_preferences.client_id and c.reference_code=client_preferences.client_reference and c.profile_id=(select auth.uid())));
create function private.bvrb3r_check_preference_owner() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.client_id is null and TG_OP = 'UPDATE' and old.client_id is not null then
    new.default_payment_method_id := null;
    new.provider_customer_ref := null;
    new.default_payment_method_ref := null;
  end if;
  if new.client_id is not null and not exists (select 1 from public.clients c where c.id=new.client_id and c.reference_code=new.client_reference) then
    raise exception 'Client reference mismatch' using errcode='23514';
  end if;
  if new.default_payment_method_id is not null and not exists (select 1 from public.payment_methods m where m.id=new.default_payment_method_id and m.client_id=new.client_id) then
    raise exception 'Payment method owner mismatch' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function private.bvrb3r_check_preference_owner() from public, anon, authenticated;
create trigger check_preference_owner before insert or update of client_id,client_reference,default_payment_method_id on public.client_preferences for each row execute function private.bvrb3r_check_preference_owner();
notify pgrst, 'reload schema';
