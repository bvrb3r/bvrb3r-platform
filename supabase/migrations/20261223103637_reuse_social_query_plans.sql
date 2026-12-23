-- Staging social data only. Reuse plans across repeated feed reads.
-- Rollback: ALTER FUNCTION public.user_social_v3(uuid,text,uuid,text,text,text,uuid,integer,text) RESET plan_cache_mode;
ALTER FUNCTION public.user_social_v3(uuid,text,uuid,text,text,text,uuid,integer,text)
  SET plan_cache_mode TO force_generic_plan;
