-- Use the same verification sources for dashboard reads and badge presentation.
create function public.client_workspace_v1(a uuid, lane text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if lane='client' then
   return coalesce((select jsonb_agg(to_jsonb(t)) from (
    select ap.starts_at,ap.status from public.clients c join public.appointments ap on ap.client_id=c.id
    where c.profile_id=a order by ap.starts_at desc limit 40) t),'[]');
 end if;
 if lane not in ('shop','barber') or not coalesce((client_space.badges(a)->>lane)::boolean,false) then raise exception 'Access denied'; end if;
 if lane='barber' then
   return coalesce((select jsonb_agg(to_jsonb(t)) from (
    select ap.starts_at,ap.status from public.barbers b join public.appointments ap on ap.barber_id=b.id
    where b.profile_id=a and b.status='active' and b.app_approval_status='approved' and ap.ends_at>=now()
    and (select v.verification_status in ('approved','verified') and (expiration_date is null or expiration_date>=current_date)
      from public.barber_verifications v where v.user_id=a and v.barber_reference=coalesce(b.reference_code,b.id::text)
      order by updated_at desc nulls last,v.id desc limit 1)
    order by ap.starts_at limit 40) t),'[]');
 elsif lane='shop' then
   return coalesce((select jsonb_agg(jsonb_build_object('name',s.name,'city',s.city,'team',
    (select count(*) from public.barber_shop_memberships m where m.shop_reference=s.id and m.active)))
    from public.shops s where s.owner_profile_id=a and s.app_approval_status='approved'
    and (select v.verification_status in ('approved','verified') from public.shop_verifications v
      where v.user_id=a and v.shop_reference=s.id order by updated_at desc nulls last,v.id desc limit 1)),'[]');
 end if;
 raise exception 'Access denied';
end $$;
revoke all on function public.client_workspace_v1(uuid,text) from public,anon,authenticated;
grant execute on function public.client_workspace_v1(uuid,text) to service_role;

create table client_space.review_history(
 id uuid primary key default gen_random_uuid(), reviewer uuid not null, applicant uuid not null,
 kind text not null, decision text not null, reviewed_at timestamptz default now()
);
-- Architect authentication is checked in the server action. A decision can
-- never grant a badge or change canonical verification, billing or team data.
create function public.client_review_v1(reviewer_id uuid, applicant_id uuid default null,
 lane text default null, decision text default null, submitted_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if reviewer_id is null or reviewer_id=applicant_id then raise exception 'Invalid reviewer'; end if;
 if applicant_id is not null then
   if decision not in ('under_review','needs_update','rejected','closed') then raise exception 'Invalid decision'; end if;
   if decision='closed' and not coalesce((client_space.badges(applicant_id)->>lane)::boolean,false) then raise exception 'Verification required'; end if;
   update client_space.requests set status=decision where actor=applicant_id and kind=lane
     and status in ('pending','under_review') and submitted=submitted_at;
   if not found then raise exception 'Stale request'; end if;
   insert into client_space.review_history(reviewer,applicant,kind,decision) values(reviewer_id,applicant_id,lane,decision);
 end if;
 return coalesce((select jsonb_agg(to_jsonb(q)) from (
  select * from client_space.requests where status in ('pending','under_review') order by submitted limit 100
 ) q),'[]');
end $$;
revoke all on function public.client_review_v1(uuid,uuid,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.client_review_v1(uuid,uuid,text,text,timestamptz) to service_role;
