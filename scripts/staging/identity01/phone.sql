-- Staging-only companion to the verified phone route. No tokens, codes,
-- session material or user-selected profile identifiers enter this function.
-- The server alone supplies the authenticated subject and provider decision.
create function public.staging_contact_check_v1(
  subject_id uuid, request_id uuid, destination text, completed_attempt integer
) returns integer
language plpgsql security invoker set search_path = ''
as $check$
declare
  current_request public.phone_verification_challenges%rowtype;
  attempt integer;
  stamp timestamptz;
begin
  if subject_id is null or request_id is null or destination is null or
     destination !~ '^\+[1-9][0-9]{6,14}$' or completed_attempt is null then
    return 0;
  end if;
  -- Both phases serialize against a change of the canonical phone number.
  perform 1 from public.profiles p
    where p.id = subject_id and p.phone = destination for update;
  if not found then return 0; end if;
  select c.* into current_request from public.phone_verification_challenges c
    where c.profile_id = subject_id
    order by c.created_at desc, c.id desc limit 1 for update;
  if not found then return 0; end if;
  stamp := clock_timestamp();
  if current_request.id is distinct from request_id or
     current_request.phone is distinct from destination or
     current_request.consumed_at is not null or
     current_request.expires_at is null or current_request.expires_at <= stamp then
    return 0;
  end if;
  attempt := coalesce(current_request.attempt_count, 0);
  if completed_attempt = 0 then
    if attempt >= 5 then return -1; end if;
    update public.phone_verification_challenges set attempt_count = attempt + 1
      where id = request_id and profile_id = subject_id and consumed_at is null;
    if not found then return 0; end if;
    return attempt + 1;
  end if;

  -- Only the server calls the completion step after the provider check.
  if completed_attempt < 1 or completed_attempt > 5 or completed_attempt > attempt then return 0; end if;
  update public.phone_verification_challenges set consumed_at = stamp
    where id = request_id and profile_id = subject_id and consumed_at is null;
  if not found then return 0; end if;
  update public.profiles set phone_verified_at = stamp
    where id = subject_id and phone = destination;
  if not found then raise exception 'Contact state changed'; end if;
  return completed_attempt;
end
$check$;

revoke all on function public.staging_contact_check_v1(uuid,uuid,text,integer)
  from public, anon, authenticated;
grant execute on function public.staging_contact_check_v1(uuid,uuid,text,integer)
  to service_role;
