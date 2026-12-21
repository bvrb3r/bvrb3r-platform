begin;
create schema private;create schema auth;create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create role anon;create role authenticated;create role service_role bypassrls;
create table clients(id uuid primary key,reference_code text unique,profile_id uuid);
create table payment_methods(id uuid primary key,client_id uuid);
create table client_preferences(client_reference text,client_email text,favorite_shop_reference text,preferred_location_reference text,preferred_style_tag_ids text,prefers_instant_booking text,updated_at text,created_at text,preferred_city text,preferred_state text,preferred_postal_code text);
grant all on clients,payment_methods,client_preferences to service_role;
grant select,insert,update on client_preferences to anon,authenticated;
insert into clients values ('00000000-0000-4000-8000-000000000001','clientA',gen_random_uuid()), ('00000000-0000-4000-8000-000000000002','clientB',gen_random_uuid());
insert into payment_methods values ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001');
-- APPLY_RECOVERY
set role service_role;
insert into client_preferences(client_reference,client_id,default_payment_method_id) values ('clientA','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003');
do $$ begin
begin insert into client_preferences(client_reference,client_id) values ('clientB','00000000-0000-4000-8000-000000000001');raise exception 'wrong client accepted';exception when check_violation then null;end;
begin insert into client_preferences(client_reference,client_id,default_payment_method_id) values ('clientB','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003');raise exception 'wrong card accepted';exception when check_violation then null;end;
end $$;
reset role;set role authenticated;
do $$ begin begin update client_preferences set provider_customer_ref='invalid';raise exception 'direct update accepted';exception when insufficient_privilege then null;end;end $$;
rollback;
