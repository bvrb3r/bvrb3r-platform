-- Synthetic seed only. Never leave appointments behind.
begin;
do $$
declare
 b uuid := '3738ba51-df72-585a-b043-073a3690563e';
 s uuid := '33333333-3333-3333-3333-333333333331';
 l uuid := '11111111-1111-1111-1111-111111111111';
 c uuid := 'b8bb000a-fb19-50ea-b040-7f9a40cfaf46';
 u uuid;
 a uuid;
 t timestamptz := date_trunc('day',now()) + interval '4 days 16 hours';
 r jsonb;
begin
 select id into strict u from public.profiles where email='client@bvrb3r.demo';
 r := public.pr20_create_slot_hold(b,s,l,t,repeat('1',64),u,null,'bvrb3r_app');
 if r->>'outcome' is distinct from 'created' then raise exception 'hold %',r; end if;
 r := public.pr20_create_slot_hold(b,s,l,t,repeat('2',64),u,null,'bvrb3r_app');
 if r->>'reason' is distinct from 'slot_unavailable' then raise exception 'conflict %',r; end if;
 r := public.pr20_confirm_booking(repeat('1',64),u,null,c,u,'client');
 if r->>'outcome' is distinct from 'confirmed' or r->>'servicePriceCents' is distinct from '5500' then raise exception 'confirm %',r; end if;
 a := (r->>'appointmentId')::uuid;
 r := public.pr20_create_slot_hold(b,s,l,t+interval '1 day',repeat('3',64),u,null,'bvrb3r_app');
 if r->>'outcome' is distinct from 'created' then raise exception 'new hold %',r; end if;
 r := public.pr20_reschedule_booking(a,1,repeat('3',64),u,'client');
 if r->>'revision' is distinct from '2' then raise exception 'reschedule %',r; end if;
 r := public.pr20_cancel_booking(a,1,u,'client');
 if r->>'reason' is distinct from 'stale_revision' then raise exception 'stale %',r; end if;
 r := public.pr20_cancel_booking(a,2,u,'client');
 if r->>'outcome' is distinct from 'cancelled' then raise exception 'cancel %',r; end if;
end $$;
rollback;
