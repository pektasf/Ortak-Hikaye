
alter table public.word_chain_room_players
  add column if not exists is_active boolean not null default true,
  add column if not exists left_early boolean not null default false,
  add column if not exists penalty_points integer not null default 0 check (penalty_points >= 0),
  add column if not exists left_at timestamptz,
  add column if not exists removed_by uuid references public.profiles(id),
  add column if not exists exit_reason text;

alter table public.word_chain_rooms
  add column if not exists ended_by uuid references public.profiles(id),
  add column if not exists end_reason text;

create or replace function private.advance_word_chain_room(p_room_id uuid)
returns void language plpgsql security definer
set search_path to 'public','private'
as $function$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_required integer;
  v_deadline timestamptz;
  v_next_position integer;
  v_next_round integer;
  v_guard integer:=0;
begin
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then return; end if;

  if v_room.game_deadline_at is not null and now()>=v_room.game_deadline_at then
    update public.word_chain_rooms
    set status='finished',finished_at=now(),game_deadline_at=null,
        game_paused_remaining_ms=null,turn_deadline_at=null,current_deadline_at=null,
        turn_paused_remaining_ms=null,paused_remaining_ms=null,end_reason='time_expired',updated_at=now()
    where id=p_room_id;
    return;
  end if;

  v_required:=case when v_room.game_mode='story_chain' then 4 else 2 end;
  select count(*)::integer into v_count from public.word_chain_room_players
  where room_id=p_room_id and is_active=true;
  if v_count<v_required then
    update public.word_chain_rooms
    set status='finished',finished_at=now(),game_deadline_at=null,
        game_paused_remaining_ms=null,turn_deadline_at=null,current_deadline_at=null,
        turn_paused_remaining_ms=null,paused_remaining_ms=null,
        end_reason='not_enough_players',updated_at=now()
    where id=p_room_id;
    return;
  end if;

  if v_room.turn_duration_seconds is null or v_room.turn_deadline_at is null then return; end if;
  v_deadline:=v_room.turn_deadline_at;
  v_next_position:=v_room.current_turn_position;
  v_next_round:=v_room.current_round;
  while v_deadline<=now() and v_guard<100 loop
    v_next_position:=v_next_position+1;
    if v_next_position>v_count then
      v_next_position:=1;
      v_next_round:=v_next_round+1;
    end if;
    v_deadline:=v_deadline+make_interval(secs=>v_room.turn_duration_seconds);
    v_guard:=v_guard+1;
  end loop;
  if v_guard>0 then
    update public.word_chain_rooms
    set current_turn_position=v_next_position,current_round=v_next_round,
        turn_started_at=v_deadline-make_interval(secs=>turn_duration_seconds),
        turn_deadline_at=v_deadline,current_deadline_at=v_deadline,updated_at=now()
    where id=p_room_id;
  end if;
end;
$function$;

create or replace function public.start_word_chain_room(p_room_id uuid)
returns void language plpgsql security definer
set search_path to 'public','private'
as $function$
declare v_room public.word_chain_rooms%rowtype; v_count integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id<>auth.uid() then raise exception 'Oyunu yalnızca kurucusu başlatabilir.'; end if;
  if v_room.status<>'waiting' then raise exception 'Oyun yalnızca bekleme odasından başlatılabilir.'; end if;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id and is_active=true;
  if v_count<>v_room.max_players then
    raise exception 'Oyunu başlatmak için seçilen oyuncu sayısı tamamlanmalı (% / %).',v_count,v_room.max_players;
  end if;
  update public.word_chain_rooms
  set status='running',started_at=now(),game_deadline_at=now()+make_interval(secs=>total_duration_seconds),
      game_paused_remaining_ms=null,current_slot=0,current_turn_position=1,current_round=1,
      turn_started_at=now(),
      turn_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      current_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      turn_paused_remaining_ms=null,paused_remaining_ms=null,ended_by=null,end_reason=null,updated_at=now()
  where id=p_room_id;
end;
$function$;

create or replace function public.join_word_chain_room(p_invite_code text)
returns uuid language plpgsql security definer
set search_path to 'public','private'
as $function$
declare v_room public.word_chain_rooms%rowtype; v_position integer;
begin
  if auth.uid() is null then raise exception 'Odaya katılmak için giriş yapmalısın.'; end if;
  select * into v_room from public.word_chain_rooms where invite_code=upper(btrim(p_invite_code)) for update;
  if not found then raise exception 'Davet kodu geçersiz.'; end if;
  if exists(select 1 from public.word_chain_room_players where room_id=v_room.id and user_id=auth.uid() and is_active=true) then
    return v_room.id;
  end if;
  if exists(select 1 from public.word_chain_room_players where room_id=v_room.id and user_id=auth.uid() and is_active=false) then
    raise exception 'Bu oyundan ayrıldığın veya çıkarıldığın için yeniden katılamazsın.';
  end if;
  if v_room.status<>'waiting' then raise exception 'Bu oyun başlamış veya sona ermiş; yeni oyuncu katılamaz.'; end if;
  select coalesce(max(position),0)+1 into v_position
  from public.word_chain_room_players where room_id=v_room.id and is_active=true;
  if v_position>v_room.max_players then raise exception 'Bu oyun odası belirlenen oyuncu sayısına ulaştı.'; end if;
  insert into public.word_chain_room_players(room_id,user_id,position) values(v_room.id,auth.uid(),v_position);
  return v_room.id;
end;
$function$;

create or replace function public.get_word_chain_room_status(p_room_id uuid)
returns jsonb language plpgsql security definer
set search_path to 'public','private'
as $function$
declare
  v_room public.word_chain_rooms%rowtype;
  v_active uuid;
  v_name text;
  v_remaining bigint;
  v_last_word text;
begin
  if auth.uid() is null or not exists(
    select 1 from public.word_chain_room_players
    where room_id=p_room_id and user_id=auth.uid() and is_active=true
  ) then raise exception 'Bu oyun odasına erişimin yok veya artık oyuncu değilsin.'; end if;

  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id;
  if not found then raise exception 'Oyun odası artık mevcut değil.'; end if;
  select user_id into v_active from public.word_chain_room_players
  where room_id=p_room_id and position=v_room.current_turn_position and is_active=true;
  select display_name into v_name from public.profiles where id=v_active;
  select word into v_last_word from public.word_chain_room_entries
  where room_id=p_room_id and word is not null order by slot_number desc limit 1;
  v_last_word:=coalesce(v_last_word,v_room.chain_seed_word);

  if v_room.status='running' and v_room.turn_deadline_at is not null then
    v_remaining:=greatest(0,floor(extract(epoch from (v_room.turn_deadline_at-now()))*1000));
  else v_remaining:=null; end if;

  return jsonb_build_object(
    'room',to_jsonb(v_room),
    'players',(select coalesce(jsonb_agg(jsonb_build_object(
      'user_id',p.user_id,'display_name',coalesce(pr.display_name,'Oyuncu'),'position',p.position,
      'score',p.score,'is_active',p.is_active,'left_early',p.left_early,
      'penalty_points',p.penalty_points,'left_at',p.left_at,'exit_reason',p.exit_reason
    ) order by p.is_active desc,p.position,p.joined_at),'[]'::jsonb)
      from public.word_chain_room_players p join public.profiles pr on pr.id=p.user_id where p.room_id=p_room_id),
    'entries',(select coalesce(jsonb_agg(jsonb_build_object(
      'slot_number',e.slot_number,'player_id',e.player_id,'display_name',coalesce(pr.display_name,'Oyuncu'),
      'player_word_number',e.player_word_number,'word',e.word,'points',e.points,'submitted_at',e.submitted_at,
      'turn_number',e.turn_number,'word_index_in_turn',e.word_index_in_turn
    ) order by e.slot_number),'[]'::jsonb)
      from public.word_chain_room_entries e join public.profiles pr on pr.id=e.player_id where e.room_id=p_room_id),
    'active_player_id',v_active,'active_player_name',v_name,'remaining_ms',v_remaining,
    'total_slots',null,'slot_duration_ms',null,'current_round',v_room.current_round,
    'current_turn_position',v_room.current_turn_position,'chain_current_word',v_last_word,
    'chain_next_letter',right(regexp_replace(private.normalize_word_chain_word(v_last_word),'[^[:alpha:]]','','g'),1)
  );
end;
$function$;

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
    select user_id,row_number() over(order by joined_at,user_id)::integer as new_position
    from public.word_chain_room_players where room_id=p_room_id and is_active=true
  )
  update public.word_chain_room_players p set position=r.new_position
  from active_rank r where p.room_id=p_room_id and p.user_id=r.user_id;
  with inactive_rank as (
    select user_id,1000000+row_number() over(order by left_at nulls last,joined_at,user_id)::integer as new_position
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
      where room_id=p_room_id and is_active=true order by joined_at,user_id limit 1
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

create or replace function public.leave_word_chain_room(p_room_id uuid)
returns void language plpgsql security definer
set search_path to 'public','private'
as $function$
begin
  if auth.uid() is null then raise exception 'Oyundan ayrılmak için giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  perform private.apply_word_chain_player_exit(p_room_id,auth.uid(),auth.uid(),'left');
end;
$function$;

create or replace function public.kick_word_chain_room_player(p_room_id uuid,p_target_user_id uuid)
returns void language plpgsql security definer
set search_path to 'public','private'
as $function$
declare v_room public.word_chain_rooms%rowtype;
begin
  if auth.uid() is null then raise exception 'Oyuncu çıkarmak için giriş yapmalısın.'; end if;
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id<>auth.uid() then raise exception 'Oyuncuları yalnızca oyunun kurucusu yönetebilir.'; end if;
  if p_target_user_id=auth.uid() then raise exception 'Kendini buradan çıkaramazsın; oyundan ayrıl seçeneğini kullan.'; end if;
  if not exists(select 1 from public.word_chain_room_players where room_id=p_room_id and user_id=p_target_user_id and is_active=true) then
    raise exception 'Oyuncu odada aktif değil.';
  end if;
  perform private.advance_word_chain_room(p_room_id);
  perform private.apply_word_chain_player_exit(p_room_id,p_target_user_id,auth.uid(),'kicked');
end;
$function$;

create or replace function public.delete_word_chain_room(p_room_id uuid)
returns void language plpgsql security definer
set search_path to 'public','private'
as $function$
declare v_room public.word_chain_rooms%rowtype;
begin
  if auth.uid() is null then raise exception 'Odayı silmek için giriş yapmalısın.'; end if;
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id<>auth.uid() then raise exception 'Odayı yalnızca mevcut kurucusu silebilir.'; end if;
  if v_room.status not in ('waiting','finished') then raise exception 'Devam eden oyunu önce bitirmelisin.'; end if;
  delete from public.word_chain_rooms where id=p_room_id;
end;
$function$;

create or replace function public.end_word_chain_room(p_room_id uuid)
returns void language plpgsql security definer
set search_path to 'public','private'
as $function$
declare v_room public.word_chain_rooms%rowtype; v_early boolean;
begin
  if auth.uid() is null then raise exception 'Oyunu bitirmek için giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id<>auth.uid() then raise exception 'Oyunu yalnızca mevcut kurucusu bitirebilir.'; end if;
  if v_room.status='finished' then raise exception 'Oyun zaten sona ermiş.'; end if;
  v_early:=v_room.status in ('running','paused') and (v_room.game_deadline_at is null or now()<v_room.game_deadline_at);
  if v_early then
    update public.word_chain_room_players
    set penalty_points=penalty_points+10,
        score=case when v_room.game_mode='word_chain' then greatest(0,score-10) else score end,
        exit_reason='moderator_ended_early'
    where room_id=p_room_id and user_id=auth.uid() and is_active=true;
  end if;
  update public.word_chain_rooms
  set status='finished',finished_at=now(),game_deadline_at=null,game_paused_remaining_ms=null,
      turn_deadline_at=null,current_deadline_at=null,turn_paused_remaining_ms=null,paused_remaining_ms=null,
      ended_by=auth.uid(),end_reason=case when v_early then 'moderator_ended_early'
        when v_room.status='waiting' then 'moderator_ended_waiting' else 'moderator_ended' end,
      updated_at=now()
  where id=p_room_id;
end;
$function$;

create or replace function public.finish_word_chain_room_turn(p_room_id uuid)
returns void language plpgsql security definer
set search_path to 'public','private'
as $function$
declare v_room public.word_chain_rooms%rowtype; v_count integer; v_next integer; v_round integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun devam etmiyor.'; end if;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id and is_active=true;
  if not exists(select 1 from public.word_chain_room_players where room_id=p_room_id and position=v_room.current_turn_position and user_id=auth.uid() and is_active=true)
     and v_room.moderator_id<>auth.uid() then
    raise exception 'Yalnızca sıradaki oyuncu veya moderatör turu bitirebilir.';
  end if;
  v_next:=v_room.current_turn_position+1;
  v_round:=v_room.current_round;
  if v_next>v_count then v_next:=1; v_round:=v_round+1; end if;
  update public.word_chain_rooms
  set current_turn_position=v_next,current_round=v_round,turn_started_at=now(),
      turn_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      current_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      updated_at=now()
  where id=p_room_id;
end;
$function$;

create or replace function public.get_my_word_chain_room_history(p_limit integer default 20)
returns jsonb language sql stable security definer
set search_path to 'public','private'
as $function$
  with completed as (
    select r.id,r.title,r.game_mode,r.finished_at,r.created_at,mine.score as my_score,
      mine.penalty_points as my_penalty_points,mine.exit_reason as my_exit_reason
    from public.word_chain_rooms r
    join public.word_chain_room_players mine on mine.room_id=r.id and mine.user_id=auth.uid()
    where auth.uid() is not null and r.status='finished'
    order by r.finished_at desc nulls last
    limit greatest(1,least(coalesce(p_limit,20),50))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'room_id',c.id,'title',c.title,'game_mode',c.game_mode,'finished_at',c.finished_at,'created_at',c.created_at,
    'my_score',c.my_score,'my_penalty_points',c.my_penalty_points,'my_exit_reason',c.my_exit_reason,
    'my_contributions',(select count(*) from public.word_chain_room_entries e where e.room_id=c.id and e.player_id=auth.uid()),
    'my_words',(select coalesce(sum(cardinality(regexp_split_to_array(btrim(e.word),'[[:space:]]+'))),0)
      from public.word_chain_room_entries e where e.room_id=c.id and e.player_id=auth.uid() and e.word is not null),
    'player_count',(select count(*) from public.word_chain_room_players p where p.room_id=c.id),
    'entry_count',(select count(*) from public.word_chain_room_entries e where e.room_id=c.id),
    'results',(select coalesce(jsonb_agg(jsonb_build_object(
        'rank',ranked.rank,'user_id',ranked.user_id,'display_name',ranked.display_name,
        'score',ranked.score,'penalty_points',ranked.penalty_points,'contributions',ranked.contributions,
        'effective_contributions',ranked.effective_contributions,'word_count',ranked.word_count,
        'is_active',ranked.is_active,'exit_reason',ranked.exit_reason
      ) order by ranked.rank),'[]'::jsonb)
      from (
        select row_number() over (
          order by case when c.game_mode='story_chain' then agg.effective_contributions else wp.score end desc,
            agg.word_count desc,wp.position asc
        ) as rank,
        wp.user_id,coalesce(pr.display_name,'Oyuncu') as display_name,wp.score,wp.penalty_points,
        agg.contributions,agg.effective_contributions,agg.word_count,wp.is_active,wp.exit_reason
        from public.word_chain_room_players wp
        left join public.profiles pr on pr.id=wp.user_id
        left join lateral (
          select count(*)::integer as contributions,
            greatest(count(*)::integer-floor(wp.penalty_points/10.0)::integer,0) as effective_contributions,
            coalesce(sum(cardinality(regexp_split_to_array(btrim(e.word),'[[:space:]]+'))),0)::integer as word_count
          from public.word_chain_room_entries e where e.room_id=c.id and e.player_id=wp.user_id and e.word is not null
        ) agg on true
        where wp.room_id=c.id
      ) ranked
    ),
    'winner_name',(select coalesce(pr.display_name,'Oyuncu')
      from public.word_chain_room_players wp left join public.profiles pr on pr.id=wp.user_id
      left join lateral (
        select count(*)::integer as contributions,
          greatest(count(*)::integer-floor(wp.penalty_points/10.0)::integer,0) as effective_contributions,
          coalesce(sum(cardinality(regexp_split_to_array(btrim(e.word),'[[:space:]]+'))),0)::integer as word_count
        from public.word_chain_room_entries e where e.room_id=c.id and e.player_id=wp.user_id and e.word is not null
      ) agg on true
      where wp.room_id=c.id
      order by case when c.game_mode='story_chain' then agg.effective_contributions else wp.score end desc,
        agg.word_count desc,wp.position asc limit 1)
  ) order by c.finished_at desc nulls last),'[]'::jsonb)
  from completed c;
$function$;

revoke all on function public.leave_word_chain_room(uuid) from public,anon;
revoke all on function public.kick_word_chain_room_player(uuid,uuid) from public,anon;
revoke all on function public.delete_word_chain_room(uuid) from public,anon;
grant execute on function public.leave_word_chain_room(uuid) to authenticated;
grant execute on function public.kick_word_chain_room_player(uuid,uuid) to authenticated;
grant execute on function public.delete_word_chain_room(uuid) to authenticated;
