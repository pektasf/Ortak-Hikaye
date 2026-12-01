
create or replace function private.apply_word_chain_player_exit(
  p_room_id uuid,p_target_user_id uuid,p_actor_id uuid,p_reason text
)
returns void language plpgsql security definer
set search_path to 'public','private'
as $function$
declare
  v_room public.word_chain_rooms%rowtype;
  v_target_position integer;
  v_current_user uuid;
  v_next_user uuid;
  v_new_position integer;
  v_active_count integer;
  v_required integer;
  v_penalty boolean;
begin
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status='finished' then raise exception 'Oyun artık devam etmiyor.'; end if;
  select position into v_target_position from public.word_chain_room_players
    where room_id=p_room_id and user_id=p_target_user_id and is_active=true for update;
  if not found then raise exception 'Oyuncu odada aktif değil.'; end if;

  select user_id into v_current_user from public.word_chain_room_players
    where room_id=p_room_id and position=v_room.current_turn_position and is_active=true;
  select user_id into v_next_user from public.word_chain_room_players
    where room_id=p_room_id and is_active=true and position>v_target_position
    order by position limit 1;
  if v_next_user is null then
    select user_id into v_next_user from public.word_chain_room_players
      where room_id=p_room_id and is_active=true and user_id<>p_target_user_id
      order by position limit 1;
  end if;

  v_penalty:=v_room.status in ('running','paused');
  update public.word_chain_room_players
  set is_active=false,left_early=v_penalty,penalty_points=penalty_points+case when v_penalty then 10 else 0 end,
      score=case when v_penalty and v_room.game_mode='word_chain' then greatest(0,score-10) else score end,
      left_at=now(),removed_by=case when p_reason='kicked' then p_actor_id else null end,
      exit_reason=case when v_penalty then case when p_reason='kicked' then 'kicked_early' else 'left_early' end
                    else case when p_reason='kicked' then 'kicked_waiting' else 'left_waiting' end end
  where room_id=p_room_id and user_id=p_target_user_id;

  update public.word_chain_room_players set position=position+2000000 where room_id=p_room_id;
  with active_rank as (
    select user_id,row_number() over(order by position)::integer as new_position
    from public.word_chain_room_players where room_id=p_room_id and is_active=true
  )
  update public.word_chain_room_players p set position=r.new_position
  from active_rank r where p.room_id=p_room_id and p.user_id=r.user_id;
  with inactive_rank as (
    select user_id,1000000+row_number() over(order by position)::integer as new_position
    from public.word_chain_room_players where room_id=p_room_id and is_active=false
  )
  update public.word_chain_room_players p set position=r.new_position
  from inactive_rank r where p.room_id=p_room_id and p.user_id=r.user_id;

  select count(*)::integer into v_active_count from public.word_chain_room_players
    where room_id=p_room_id and is_active=true;
  v_required:=case when v_room.game_mode='story_chain' then 4 else 2 end;

  if v_room.moderator_id=p_target_user_id and v_active_count>0 then
    update public.word_chain_rooms set moderator_id=(
      select user_id from public.word_chain_room_players
      where room_id=p_room_id and is_active=true order by position limit 1
    ) where id=p_room_id;
  end if;

  if v_active_count=0 and v_room.status='waiting' then
    delete from public.word_chain_rooms where id=p_room_id;
    return;
  end if;

  if v_room.status in ('running','paused') and v_active_count<v_required then
    update public.word_chain_rooms
    set status='finished',finished_at=now(),game_deadline_at=null,game_paused_remaining_ms=null,
        turn_deadline_at=null,current_deadline_at=null,turn_paused_remaining_ms=null,paused_remaining_ms=null,
        end_reason='not_enough_players',updated_at=now()
    where id=p_room_id;
    return;
  end if;

  if v_room.status='running' and v_active_count>=v_required then
    if v_current_user=p_target_user_id then
      select position into v_new_position from public.word_chain_room_players
        where room_id=p_room_id and user_id=v_next_user and is_active=true;
    else
      select position into v_new_position from public.word_chain_room_players
        where room_id=p_room_id and user_id=v_current_user and is_active=true;
    end if;
    update public.word_chain_rooms
    set current_turn_position=coalesce(v_new_position,1),
        turn_started_at=case when v_current_user=p_target_user_id then now() else turn_started_at end,
        turn_deadline_at=case when v_current_user=p_target_user_id and turn_duration_seconds is not null
          then now()+make_interval(secs=>turn_duration_seconds) else turn_deadline_at end,
        current_deadline_at=case when v_current_user=p_target_user_id and turn_duration_seconds is not null
          then now()+make_interval(secs=>turn_duration_seconds) else current_deadline_at end,
        updated_at=now()
    where id=p_room_id;
  elsif v_room.status='paused' and v_active_count>=v_required then
    if v_current_user=p_target_user_id then
      select position into v_new_position from public.word_chain_room_players
        where room_id=p_room_id and user_id=v_next_user and is_active=true;
    else
      select position into v_new_position from public.word_chain_room_players
        where room_id=p_room_id and user_id=v_current_user and is_active=true;
    end if;
    update public.word_chain_rooms set current_turn_position=coalesce(v_new_position,1),updated_at=now()
    where id=p_room_id;
  end if;
end;
$function$;
revoke all on function private.apply_word_chain_player_exit(uuid,uuid,uuid,text) from public,anon,authenticated;
