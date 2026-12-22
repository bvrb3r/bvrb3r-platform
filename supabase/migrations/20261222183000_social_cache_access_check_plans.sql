CREATE OR REPLACE FUNCTION client_space.can_chat(a uuid, b uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin return (
 select a<>b and client_space.visible(a,b) and client_space.visible(b,a)
 and not exists(select from client_space.preferences where actor in (a,b) and inbox='off')
 and exists(select from client_space.edges where actor=a and target=b and kind='follow')
 and exists(select from client_space.edges where actor=b and target=a and kind='follow')
); end;
$function$;
CREATE OR REPLACE FUNCTION client_space.can_open(viewer uuid, item uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin return (
 select exists(select from client_space.posts t where t.id=item and client_space.viewable(viewer,t.id)
 and (t.original is null or client_space.viewable(viewer,t.original)))
); end;
$function$;
CREATE OR REPLACE FUNCTION client_space.invitable(src uuid, dst uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin return (
 select src<>dst and client_space.visible(src,dst) and client_space.visible(dst,src)
 and exists(select from client_space.preferences where actor=dst and accept_requests and inbox<>'off')
 and not exists(select from client_space.preferences where actor=src and inbox='off')
 and (select count(*) from public.profiles where id in (src,dst) and phone_verified_at is not null and onboarding_state='active' and public_username is not null)=2
 and exists(select from client_space.edges where actor=src and target=dst and kind='follow')
 and not exists(select from client_space.edges where actor=dst and target=src and kind='follow')
); end;
$function$;
CREATE OR REPLACE FUNCTION client_space.limited(k text, i uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin return (
 select exists(select from client_space.safety_cases where kind=k and item=i and status in ('limited','appealed','upheld'))
); end;
$function$;
CREATE OR REPLACE FUNCTION client_space.reachable(a uuid, b uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin return (
 select a=b or (not exists(select from public.account_privacy_lifecycles where profile_id=b and (not profile_visible or status in ('deleted','deactivated','deletion_grace'))) and exists(select from client_space.adult_access where actor=b and eligible) and not exists(select from client_space.social_controls where actor=b and closure_requested is not null) and 
 not exists(select from client_space.edges where (actor=a and target=b and kind in ('block','mute')) or (actor=b and target=a and kind='block'))
 and not exists(select from public.culture_profile_blocks where active and ((blocker_profile_id=a and blocked_profile_id=b) or (blocker_profile_id=b and blocked_profile_id=a)))
 and not exists(select from public.culture_profile_mutes where active and muter_profile_id=a and muted_profile_id=b)
 and not exists(select from public.message_user_blocks where (blocker_profile_id=a and blocked_profile_id=b) or (blocker_profile_id=b and blocked_profile_id=a))
 and not exists(select from public.privacy_preferences where profile_id=b and public_profile_visibility in ('private','hidden','off'))
 )
); end;
$function$;
CREATE OR REPLACE FUNCTION client_space.viewable(viewer uuid, item uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin return (
 select exists(select from client_space.posts p where p.id=item and not client_space.limited('post',p.id) and not client_space.limited('member',p.actor) and not p.hidden and not p.archived
  and (not p.story or p.created>now()-interval '24 hours') and client_space.visible(viewer,p.actor)
  and not exists(select from client_space.actions where post=item and actor=viewer and kind='report')
  and not exists(select from client_space.feedback where post=item and actor=viewer and dismissed))
); end;
$function$;
CREATE OR REPLACE FUNCTION client_space.visible(a uuid, b uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin return (
 select client_space.reachable(a,b) and (a=b or (not client_space.limited('member',b) and (not exists(select from client_space.social_controls where actor=b and locked)
 or exists(select from client_space.edges where actor=a and target=b and kind='follow'))))
); end;
$function$;