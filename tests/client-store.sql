do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); l uuid:=gen_random_uuid(); p uuid:=gen_random_uuid();
 k uuid:=gen_random_uuid(); cart jsonb; x jsonb;
begin
 insert into public.profiles(id,role,email,full_name) values(a,'client_user',a||'@example.invalid','Test'),(b,'client_user',b||'@example.invalid','Other');
 insert into public.locations(id,name,neighborhood,city,state) values(l,'Test Shop','Test','Test','FL');
 insert into public.retail_products(id,location_id,name,sku,price,stock) values(p,l,'Fixture',p::text,12.50,2);
 cart:=jsonb_build_object(p::text,jsonb_build_object('quantity',2,'cents',1250));
 perform public.client_store_preview(a,cart,k);
 x:=public.client_store_preview(a,cart,k);
 if jsonb_array_length(x->'orders')<>1 or x->'orders'->0->>'total_cents' is distinct from '2500' then raise exception 'Duplicate or incorrect order'; end if;
 if public.client_store_preview(b)->'orders'<>'[]'::jsonb then raise exception 'Other customer order'; end if;
 if (select stock from public.retail_products where id=p)<>2 then raise exception 'Stock changed'; end if;
 begin
  perform public.client_store_preview(a,jsonb_build_object(p::text,jsonb_build_object('quantity',3,'cents',1250)),gen_random_uuid());
  raise exception 'Oversold';
 exception when raise_exception then if sqlerrm<>'Check stock and prices' then raise; end if;end;
 begin
  perform public.client_store_preview(a,jsonb_build_object(p::text,jsonb_build_object('quantity',1,'cents',1)),gen_random_uuid());
  raise exception 'Wrong price accepted';
 exception when raise_exception then if sqlerrm<>'Check stock and prices' then raise; end if;end;
end $$;
select 'PASS: exact total, duplicate request, stock, history isolation and price change' as result;
