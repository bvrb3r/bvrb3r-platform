-- Isolated sandbox. No payment provider or production inventory writes.
create table client_space.test_orders (
 id uuid primary key default gen_random_uuid(),
 actor uuid not null references public.profiles on delete cascade,
 request_id uuid not null, items jsonb not null, total_cents bigint not null check(total_cents>0),
 created timestamptz default now(), unique(actor,request_id)
);
create index on client_space.test_orders(actor,created desc);
create function public.client_store_preview(a uuid, cart jsonb default null, request_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item record; product public.retail_products%rowtype; lines jsonb:='[]'; total bigint:=0; qty int; cents bigint;
begin
 if not exists(select from public.profiles where id=a) then raise exception 'Profile required'; end if;
 if cart is not null then
   if request_id is null or jsonb_typeof(cart)<>'object' or cart='{}' or (select count(*) from jsonb_each(cart))>25 then raise exception 'Invalid order'; end if;
   perform pg_advisory_xact_lock(hashtext(a::text));
   if not exists(select from client_space.test_orders o where o.actor=a and o.request_id=client_store_preview.request_id) then
    for item in select * from jsonb_each(cart) order by key loop
      select * into strict product from public.retail_products where id=item.key::uuid and price>0 for share;
      qty:=(item.value->>'quantity')::int;
      cents:=round(product.price*100)::bigint;
      if qty is null or qty not between 1 and least(10,product.stock) or cents is distinct from (item.value->>'cents')::bigint then raise exception 'Check stock and prices'; end if;
      total:=total+qty*cents;
      lines:=lines||jsonb_build_array(jsonb_build_object('name',product.name,'quantity',qty,'cents',cents,'id',product.id));
    end loop;
    insert into client_space.test_orders(actor,request_id,items,total_cents) values(a,request_id,lines,total);
   end if;
 end if;
 return jsonb_build_object('catalog',coalesce((select jsonb_agg(to_jsonb(p)) from (
 select r.id,r.name,round(r.price*100)::bigint cents,least(10,r.stock) stock,l.name location from public.retail_products r join public.locations l on l.id=r.location_id
 where r.stock>0 and r.price>0 order by r.name,r.id limit 100) p),'[]'),
 'orders',coalesce((select jsonb_agg(to_jsonb(o)) from (
 select id,items,total_cents,created from client_space.test_orders where actor=a order by created desc limit 50) o),'[]'));
end $$;
revoke all on function public.client_store_preview(uuid,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.client_store_preview(uuid,jsonb,uuid) to service_role;
