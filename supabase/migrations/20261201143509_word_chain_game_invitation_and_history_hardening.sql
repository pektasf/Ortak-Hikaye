create or replace function public.send_word_chain_room_invite(p_room_id uuid, p_invitee_id uuid)
returns uuid language plpgsql security definer set search_path to 'public','private'
as $function$
declare v_room public.word_chain_rooms%rowtype; v_invite_id uuid; v_count integer;
begin
  if auth.uid() is null then raise exception 'Davet göndermek için giriş yapmalısın.'; end if;
  if p_invitee_id is null or p_invitee_id=auth.uid() then raise exception 'Kendine davet gönderemezsin.'; end if;
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id<>auth.uid() then raise exception 'Yalnızca oda moderatörü davet gönderebilir.'; end if;
  if v_room.status<>'waiting' then raise exception 'Oyuncu daveti yalnızca oyun başlamadan gönderilebilir.'; end if;
  if not exists(select 1 from auth.users u join public.profiles p on p.id=u.id where u.id=p_invitee_id and coalesce(u.is_anonymous,false)=false) then
    raise exception 'Yalnızca kayıtlı yazar hesaplarına davet gönderebilirsin.';
  end if;
  if exists(select 1 from public.word_chain_room_players where room_id=p_room_id and user_id=p_invitee_id) then raise exception 'Bu yazar zaten odada.'; end if;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  if v_count>=v_room.max_players then raise exception 'Oda dolu.'; end if;
  insert into public.word_chain_room_invites(room_id,inviter_id,invitee_id,status,created_at,responded_at)
  values(p_room_id,auth.uid(),p_invitee_id,'pending',now(),null)
  on conflict(room_id,invitee_id) do update set inviter_id=excluded.inviter_id,status='pending',created_at=now(),responded_at=null
  where public.word_chain_room_invites.status in ('declined','expired')
  returning id into v_invite_id;
  if v_invite_id is null then raise exception 'Bu yazara bu oda için zaten bekleyen veya kabul edilmiş bir davet gönderilmiş.'; end if;
  return v_invite_id;
end;
$function$;

create or replace function public.get_my_word_chain_room_history(p_limit integer default 20)
returns jsonb language sql stable security definer set search_path to 'public','private'
as $function$
  with completed as (
    select r.id,r.title,r.game_mode,r.finished_at,r.created_at,mine.score as my_score
    from public.word_chain_rooms r
    join public.word_chain_room_players mine on mine.room_id=r.id and mine.user_id=auth.uid()
    where auth.uid() is not null and r.status='finished'
    order by r.finished_at desc nulls last
    limit greatest(1,least(coalesce(p_limit,20),50))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'room_id',c.id,'title',c.title,'game_mode',c.game_mode,'finished_at',c.finished_at,'created_at',c.created_at,'my_score',c.my_score,
    'my_contributions',(select count(*) from public.word_chain_room_entries e where e.room_id=c.id and e.player_id=auth.uid()),
    'my_words',(select coalesce(sum(cardinality(regexp_split_to_array(btrim(e.word),'[[:space:]]+'))),0) from public.word_chain_room_entries e where e.room_id=c.id and e.player_id=auth.uid() and e.word is not null),
    'player_count',(select count(*) from public.word_chain_room_players p where p.room_id=c.id),
    'entry_count',(select count(*) from public.word_chain_room_entries e where e.room_id=c.id),
    'results',(select coalesce(jsonb_agg(jsonb_build_object('rank',ranked.rank,'user_id',ranked.user_id,'display_name',ranked.display_name,'score',ranked.score,'contributions',ranked.contributions,'word_count',ranked.word_count) order by ranked.rank),'[]'::jsonb)
      from (
        select row_number() over(order by case when c.game_mode='story_chain' then agg.contributions else wp.score end desc,agg.word_count desc,wp.position asc) as rank,
          wp.user_id,coalesce(pr.display_name,'Oyuncu') as display_name,wp.score,agg.contributions,agg.word_count
        from public.word_chain_room_players wp left join public.profiles pr on pr.id=wp.user_id
        left join lateral (select count(*)::integer as contributions,coalesce(sum(cardinality(regexp_split_to_array(btrim(e.word),'[[:space:]]+'))),0)::integer as word_count
          from public.word_chain_room_entries e where e.room_id=c.id and e.player_id=wp.user_id and e.word is not null) agg on true
        where wp.room_id=c.id
      ) ranked),
    'winner_name',(select coalesce(pr.display_name,'Oyuncu') from public.word_chain_room_players wp left join public.profiles pr on pr.id=wp.user_id
      left join lateral (select count(*)::integer as contributions,coalesce(sum(cardinality(regexp_split_to_array(btrim(e.word),'[[:space:]]+'))),0)::integer as word_count
        from public.word_chain_room_entries e where e.room_id=c.id and e.player_id=wp.user_id and e.word is not null) agg on true
      where wp.room_id=c.id order by case when c.game_mode='story_chain' then agg.contributions else wp.score end desc,agg.word_count desc,wp.position asc limit 1)
  ) order by c.finished_at desc nulls last),'[]'::jsonb)
  from completed c;
$function$;
revoke all on function public.send_word_chain_room_invite(uuid,uuid) from public, anon;
grant execute on function public.send_word_chain_room_invite(uuid,uuid) to authenticated;
