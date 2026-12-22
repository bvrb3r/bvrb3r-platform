begin;
create temporary table qa_people on commit drop as select id,public_username u from public.profiles where public_username in ('niabrooks_qa','malikreed_qa','andreellis_qa','imaralane_qa');
do $$begin if (select count(*) from qa_people)<>4 then raise exception 'Requires four staging fixtures';end if;end $$;
do $$ declare a uuid;b uuid;k text;v bigint;pid uuid;begin
 select id into strict a from qa_people where u='niabrooks_qa';select id into strict b from qa_people where u='imaralane_qa';
 select revision into v from social_updates.social_signals where recipient=a;
 k:=b||'/'||gen_random_uuid()||'.webp';
 perform public.user_social_v3(b,'post',null,'Signals @niabrooks_qa',k);
 if coalesce((select revision from social_updates.social_signals where recipient=a),0)<=coalesce(v,0) then raise exception 'Signal missing';end if;
 select id into strict pid from client_space.posts where media=k;
 perform public.user_social_v3(a,'delete',pid);
 if k=any(public.social_media_cleanup(b)) then raise exception 'non-owner';end if;
 perform public.user_social_v3(b,'delete',pid);
 if not k=any(public.social_media_cleanup(b)) or k=any(public.social_media_cleanup(a)) then raise exception 'wrong queue';end if;
 if k=any(public.social_media_cleanup(b,array[k])) then raise exception 'ack';end if;
end $$;select 'pass' as notice_cleanup;
rollback;