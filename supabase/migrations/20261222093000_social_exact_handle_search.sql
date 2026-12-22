do $change$
declare
  definition text;
  original text := $old$and exists(select from client_space.posts p where p.actor=u.id and not p.story and client_space.viewable(a,p.id))
    order by public_username limit 20$old$;
  updated text := $new$and length(ltrim(term,'@')) > 0
    and (exists(select from client_space.posts p where p.actor=u.id and not p.story and client_space.viewable(a,p.id))
      or (u.onboarding_state='active' and u.phone_verified_at is not null
        and lower(u.public_username)=lower(ltrim(term,'@'))))
    order by (lower(u.public_username)=lower(ltrim(term,'@'))) desc, public_username limit 20$new$;
begin
  definition := pg_get_functiondef('public.user_social_v3(uuid,text,uuid,text,text,text,uuid,integer,text)'::regprocedure);
  if strpos(definition,original)=0 then raise exception 'Review discovery query before updating'; end if;
  execute replace(definition, original, updated);
end $change$;
