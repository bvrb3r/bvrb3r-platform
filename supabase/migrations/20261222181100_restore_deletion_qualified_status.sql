CREATE OR REPLACE FUNCTION public.pr31_restore_account_deletion(p_profile_id uuid)
 RETURNS TABLE(profile_id uuid, status text, restored_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  lifecycle public.account_privacy_lifecycles%rowtype;
  restored_time timestamptz := now();
begin
  select * into lifecycle
  from public.account_privacy_lifecycles current_lifecycle
  where current_lifecycle.profile_id = p_profile_id
  for update;

  if lifecycle.profile_id is null
    or lifecycle.status <> 'deletion_grace'
    or lifecycle.deletion_grace_ends_at <= restored_time
  then
    raise exception using
      errcode = 'P0001',
      message = 'Account deletion can no longer be restored.';
  end if;

  update public.account_privacy_lifecycles
  set status = 'restored',
      deactivated_at = null,
      deletion_requested_at = null,
      deletion_grace_ends_at = null,
      restored_at = restored_time,
      deleted_at = null,
      profile_visible = true,
      notifications_enabled = true,
      version = version + 1,
      updated_at = restored_time
  where account_privacy_lifecycles.profile_id = p_profile_id;

  update public.data_rights_requests
  set status = 'canceled',
      completed_at = restored_time,
      resolution_metadata = coalesce(resolution_metadata, '{}'::jsonb) || jsonb_build_object(
        'deletion_canceled_at', restored_time,
        'restored_losslessly', true
      ),
      updated_at = restored_time
  where data_rights_requests.profile_id = p_profile_id
    and request_type = 'deletion'
    and data_rights_requests.status in ('pending', 'processing', 'blocked');

  update compliance_private.account_deletion_finalization_jobs
  set status = 'canceled',
      canceled_at = restored_time,
      updated_at = restored_time
  where account_deletion_finalization_jobs.profile_id = p_profile_id
    and account_deletion_finalization_jobs.status in ('scheduled', 'processing', 'failed');

  delete from compliance_private.account_deletion_challenges
  where account_deletion_challenges.profile_id = p_profile_id;

  return query select p_profile_id, 'restored'::text, restored_time;
end;
$function$
;