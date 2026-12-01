-- Preserve the completed word on screen before advancing, and make incorrect full-word guesses cost points.
alter table public.hangman_rooms add column if not exists round_reveal_until timestamptz;
alter table public.hangman_room_players drop constraint if exists hangman_room_players_score_check;

CREATE OR REPLACE FUNCTION private.submit_hangman_action(p_room_id uuid, p_action text, p_value text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions'
AS $function$
declare
  v_room public.hangman_rooms%rowtype;
  v_secret private.hangman_room_secrets%rowtype;
  v_next_word private.hangman_dictionary%rowtype;
  v_value text;
  v_letter text;
  v_position integer;
  v_correct boolean := false;
  v_solved boolean := false;
  v_round_finished boolean := false;
  v_wrong integer;
  v_player_count integer;
  v_next_position integer;
  v_guess_count integer;
  v_duration integer;
  v_points integer := 0;
  v_bonus integer := 0;
  v_champion uuid;
  v_now timestamptz := clock_timestamp();
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;

  select * into v_room
  from public.hangman_rooms
  where id=p_room_id
  for update;

  if not found or v_room.status <> 'running' then
    raise exception 'Oyun şu anda tahmin kabul etmiyor.';
  end if;
  if v_room.round_reveal_until is not null then
    raise exception 'Tur sonucu gösteriliyor. Yeni tur birazdan başlayacak.';
  end if;

  if not exists (
    select 1 from public.hangman_room_players
    where room_id=p_room_id and user_id=auth.uid()
      and position=v_room.current_turn_position
  ) then
    raise exception 'Şu an başka bir oyuncunun sırası.';
  end if;

  if v_room.turn_started_at is not null
     and v_now >= v_room.turn_started_at + make_interval(secs => v_room.turn_seconds) then
    select count(*)::integer into v_player_count
    from public.hangman_room_players where room_id=p_room_id;
    v_next_position := v_room.current_turn_position + 1;
    if v_next_position > v_player_count then v_next_position := 1; end if;
    update public.hangman_rooms
    set current_turn_position=v_next_position,
        consecutive_guesses=0,
        turn_started_at=v_now
    where id=p_room_id;
    return jsonb_build_object('turn_expired',true,'correct',false,'round_finished',false);
  end if;

  select * into v_secret
  from private.hangman_room_secrets
  where room_id=p_room_id
  for update;

  if p_action = 'letter' then
    v_letter := upper(btrim(coalesce(p_value,'')));
    if char_length(v_letter) <> 1 or v_letter !~ '^[A-ZÇĞİÖŞÜ]$' then
      raise exception 'Tek bir Türkçe harf seçmelisin.';
    end if;

    select min(pos)::integer into v_position
    from generate_series(1,char_length(v_secret.secret_word)) as gs(pos)
    where upper(substr(v_secret.secret_word,pos,1))=v_letter
      and not (pos=any(v_secret.guessed_positions));

    if v_position is null then
      if v_letter=any(v_secret.guessed_letters) then
        raise exception 'Bu harfin açılabilecek başka bir konumu kalmadı.';
      end if;
      v_correct := false;
      update private.hangman_room_secrets
      set guessed_letters=array_append(guessed_letters,v_letter)
      where room_id=p_room_id;
    else
      v_correct := true;
      update private.hangman_room_secrets
      set guessed_positions=array_append(guessed_positions,v_position),
          guessed_letters=case when v_letter=any(guessed_letters)
            then guessed_letters else array_append(guessed_letters,v_letter) end
      where room_id=p_room_id;
    end if;

    insert into public.hangman_room_guesses(room_id,player_id,letter,is_correct,round_number)
    values(p_room_id,auth.uid(),v_letter,v_correct,v_room.current_round);

  elsif p_action = 'word' then
    v_value := upper(btrim(coalesce(p_value,'')));
    if char_length(v_value) < 2 or char_length(v_value) > 30 then
      raise exception 'Geçerli bir kelime yazmalısın.';
    end if;
    v_correct := v_value=upper(v_secret.secret_word);
    insert into public.hangman_room_word_guesses(room_id,player_id,guessed_word,is_correct,round_number)
    values(p_room_id,auth.uid(),v_value,v_correct,v_room.current_round);

    if v_correct then
      update private.hangman_room_secrets
      set guessed_positions=(
        select coalesce(array_agg(pos order by pos),'{}'::integer[])
        from generate_series(1,char_length(v_secret.secret_word)) as gs(pos)
      )
      where room_id=p_room_id;
    else
      update public.hangman_room_players
      set score=score-1
      where room_id=p_room_id and user_id=auth.uid();
      v_points := -1;
    end if;

  elsif p_action = 'joker' then
    if exists(select 1 from public.hangman_room_jokers where room_id=p_room_id and player_id=auth.uid()) then
      raise exception 'Joker hakkını bu oyunda zaten kullandın.';
    end if;

    select gs.pos::integer into v_position
    from generate_series(1,char_length(v_secret.secret_word)) as gs(pos)
    where not (gs.pos=any(v_secret.guessed_positions))
    order by random()
    limit 1;

    if v_position is null then raise exception 'Açılabilecek harf kalmadı.'; end if;

    insert into public.hangman_room_jokers(room_id,player_id)
    values(p_room_id,auth.uid());

    update private.hangman_room_secrets
    set guessed_positions=array_append(guessed_positions,v_position)
    where room_id=p_room_id;
    v_correct := true;
  else
    raise exception 'Geçersiz oyun işlemi.';
  end if;

  select * into v_secret from private.hangman_room_secrets where room_id=p_room_id;
  v_solved := cardinality(v_secret.guessed_positions) >= char_length(v_secret.secret_word);
  v_wrong := v_room.wrong_guesses
    + case when (p_action='letter' or p_action='word') and not v_correct then 1 else 0 end;
  v_round_finished := v_solved or v_wrong >= 6;

  if p_action='letter' and v_correct then
    v_points := 1;
    update public.hangman_room_players set score=score+1
    where room_id=p_room_id and user_id=auth.uid();
  end if;

  if v_round_finished then
    if v_solved then
      v_duration := greatest(0,floor(extract(epoch from (v_now-v_room.started_at)))::integer);
      v_bonus := 8 + greatest(0,5-floor(v_duration/30.0)::integer);
      update public.hangman_room_players
      set score=score+v_bonus
      where room_id=p_room_id and user_id=auth.uid();
      v_points := v_points + v_bonus;
    else
      v_duration := greatest(0,floor(extract(epoch from (v_now-v_room.started_at)))::integer);
    end if;

    select (
      (select count(*) from public.hangman_room_guesses
       where room_id=p_room_id and round_number=v_room.current_round)
      +
      (select count(*) from public.hangman_room_word_guesses
       where room_id=p_room_id and round_number=v_room.current_round)
      +
      (select count(*) from public.hangman_room_jokers j
       where j.room_id=p_room_id and j.used_at >= v_room.started_at)
    )::integer into v_guess_count;

    insert into private.hangman_room_round_history(
      room_id,round_number,secret_word,category,definition,winner_id,guess_count,
      wrong_guesses,duration_seconds,started_at,finished_at
    ) values(
      p_room_id,v_room.current_round,v_secret.secret_word,v_secret.category,v_secret.definition,
      case when v_solved then auth.uid() else null end,v_guess_count,
      v_wrong,v_duration,v_room.started_at,v_now
    );

    -- Keep the same round visible for seven seconds before moving to the next one.
    update public.hangman_rooms
    set wrong_guesses=v_wrong,round_reveal_until=v_now+interval '7 seconds',
        turn_started_at=null,consecutive_guesses=0,winner_id=null
    where id=p_room_id;
  else
    select count(*)::integer into v_player_count
    from public.hangman_room_players where room_id=p_room_id;

    if p_action='joker' then
      -- A joker reveals one position without consuming the player's turn.
      update public.hangman_rooms
      set wrong_guesses=v_wrong
      where id=p_room_id;
    elsif p_action='letter' and v_correct and coalesce(v_room.consecutive_guesses,0)=0 then
      update public.hangman_rooms
      set wrong_guesses=v_wrong,consecutive_guesses=1
      where id=p_room_id;
    else
      v_next_position := v_room.current_turn_position + 1;
      if v_next_position > v_player_count then v_next_position := 1; end if;
      update public.hangman_rooms
      set wrong_guesses=v_wrong,current_turn_position=v_next_position,
          consecutive_guesses=0,turn_started_at=v_now
      where id=p_room_id;
    end if;
  end if;

  return jsonb_build_object(
    'correct',v_correct,
    'solved',v_solved,
    'finished',false,
    'round_finished',v_round_finished,
    'round_number',v_room.current_round,
    'points_awarded',v_points,
    'turn_expired',false
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_hangman_room_status(p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_room public.hangman_rooms%rowtype;
  v_secret private.hangman_room_secrets%rowtype;
  v_player uuid;
  v_next_word private.hangman_dictionary%rowtype;
  v_player_count integer;
  v_next_position integer;
  v_champion uuid;
begin
  if auth.uid() is null or not exists(
    select 1 from public.hangman_room_players
    where room_id=p_room_id and user_id=auth.uid()
  ) then raise exception 'Bu oyun odasına erişimin yok.'; end if;

  select * into v_room from public.hangman_rooms where id=p_room_id for update;
  if not found then raise exception 'Oyun odası bulunamadı.'; end if;

  if v_room.status='running' and v_room.round_reveal_until is not null and v_room.round_reveal_until <= clock_timestamp() then
    if v_room.current_round < v_room.total_rounds then
      select * into v_next_word
      from private.hangman_dictionary d
      where d.is_active and char_length(d.word) between 4 and 12
        and (v_room.category_filter='Karışık' or d.category=v_room.category_filter)
        and not exists (
          select 1 from private.hangman_room_round_history h
          where h.room_id=p_room_id and h.secret_word=d.word
        )
      order by random() limit 1;
      if not found then raise exception 'Bu kategoride yeni tur için yeterli kelime kalmadı.'; end if;

      update private.hangman_room_secrets
      set secret_word=v_next_word.word,category=v_next_word.category,
          definition=v_next_word.definition,guessed_letters='{}',guessed_positions='{}'
      where room_id=p_room_id;

      select count(*)::integer into v_player_count
      from public.hangman_room_players where room_id=p_room_id;
      v_next_position := v_room.current_turn_position + 1;
      if v_next_position > v_player_count then v_next_position := 1; end if;

      update public.hangman_rooms
      set current_round=current_round+1,wrong_guesses=0,
          current_turn_position=v_next_position,consecutive_guesses=0,
          started_at=clock_timestamp(),turn_started_at=clock_timestamp(),
          winner_id=null,round_reveal_until=null
      where id=p_room_id;
    else
      select p.user_id into v_champion
      from public.hangman_room_players p
      left join (
        select winner_id,count(*)::integer as solved
        from private.hangman_room_round_history
        where room_id=p_room_id and winner_id is not null
        group by winner_id
      ) h on h.winner_id=p.user_id
      left join (
        select player_id,count(*)::integer as correct
        from public.hangman_room_guesses
        where room_id=p_room_id and is_correct
        group by player_id
      ) g on g.player_id=p.user_id
      where p.room_id=p_room_id
      order by p.score desc,coalesce(h.solved,0) desc,
               coalesce(g.correct,0) desc,p.position asc
      limit 1;

      update public.hangman_rooms
      set status='finished',finished_at=clock_timestamp(),winner_id=v_champion,
          turn_started_at=null,round_reveal_until=null
      where id=p_room_id;
    end if;
  end if;

  select * into v_room from public.hangman_rooms where id=p_room_id;
  select * into v_secret from private.hangman_room_secrets where room_id=p_room_id;
  select user_id into v_player from public.hangman_room_players
  where room_id=p_room_id and position=v_room.current_turn_position;

  return jsonb_build_object(
    'room',jsonb_build_object(
      'id',v_room.id,'invite_code',v_room.invite_code,'title',v_room.title,
      'moderator_id',v_room.moderator_id,'status',v_room.status,
      'max_players',v_room.max_players,'current_turn_position',v_room.current_turn_position,
      'wrong_guesses',v_room.wrong_guesses,'winner_id',v_room.winner_id,
      'started_at',v_room.started_at,'finished_at',v_room.finished_at,
      'current_round',v_room.current_round,'total_rounds',v_room.total_rounds,
      'turn_started_at',v_room.turn_started_at,'turn_seconds',v_room.turn_seconds,
      'consecutive_guesses',v_room.consecutive_guesses,'category_filter',v_room.category_filter,'round_reveal_until',v_room.round_reveal_until
    ),
    'masked_word',case when v_room.status='finished' or v_room.round_reveal_until is not null then v_secret.secret_word
      else (
        select string_agg(
          case when pos=any(v_secret.guessed_positions) then substr(v_secret.secret_word,pos,1) else '_' end,
          ' ' order by pos
        )
        from generate_series(1,char_length(v_secret.secret_word)) as gs(pos)
      ) end,
    'category',v_secret.category,
    'definition',v_secret.definition,
    'guessed_letters',to_jsonb(coalesce(v_secret.guessed_letters,'{}')),
    'remaining_letter_counts',(
      select coalesce(jsonb_object_agg(letter,remaining_count),'{}'::jsonb)
      from (
        select upper(substr(v_secret.secret_word,pos,1)) as letter,count(*)::integer as remaining_count
        from generate_series(1,char_length(v_secret.secret_word)) as gs(pos)
        where not (pos=any(v_secret.guessed_positions))
          and upper(substr(v_secret.secret_word,pos,1))=any(v_secret.guessed_letters)
        group by upper(substr(v_secret.secret_word,pos,1))
      ) remaining
    ),
    'joker_used',exists(
      select 1 from public.hangman_room_jokers
      where room_id=p_room_id and player_id=auth.uid()
    ),
    'players',(select coalesce(jsonb_agg(
      jsonb_build_object(
        'user_id',p.user_id,'display_name',coalesce(pr.display_name,'Oyuncu'),
        'position',p.position,'score',p.score,
        'solved_words',(select count(*)::integer from private.hangman_room_round_history h where h.room_id=p_room_id and h.winner_id=p.user_id),
        'correct_letters',(select count(*)::integer from public.hangman_room_guesses g where g.room_id=p_room_id and g.player_id=p.user_id and g.is_correct),
        'wrong_letters',((select count(*)::integer from public.hangman_room_guesses g where g.room_id=p_room_id and g.player_id=p.user_id and not g.is_correct)+(select count(*)::integer from public.hangman_room_word_guesses wg where wg.room_id=p_room_id and wg.player_id=p.user_id and not wg.is_correct)),
        'total_guesses',((select count(*)::integer from public.hangman_room_guesses g where g.room_id=p_room_id and g.player_id=p.user_id)+(select count(*)::integer from public.hangman_room_word_guesses wg where wg.room_id=p_room_id and wg.player_id=p.user_id)),
        'best_solve_seconds',(select min(h.duration_seconds) from private.hangman_room_round_history h where h.room_id=p_room_id and h.winner_id=p.user_id)
      ) order by p.position),'[]'::jsonb)
      from public.hangman_room_players p join public.profiles pr on pr.id=p.user_id
      where p.room_id=p_room_id),
    'guesses',(select coalesce(jsonb_agg(jsonb_build_object(
      'letter',g.letter,'is_correct',g.is_correct,'player_id',g.player_id,
      'display_name',coalesce(pr.display_name,'Oyuncu'),'created_at',g.created_at,
      'round_number',g.round_number,'guess_type','letter'
    ) order by g.id),'[]'::jsonb)
      from public.hangman_room_guesses g join public.profiles pr on pr.id=g.player_id
      where g.room_id=p_room_id),
    'word_guesses',(select coalesce(jsonb_agg(jsonb_build_object(
      'word',g.guessed_word,'is_correct',g.is_correct,'player_id',g.player_id,
      'display_name',coalesce(pr.display_name,'Oyuncu'),'created_at',g.created_at,
      'round_number',g.round_number
    ) order by g.id),'[]'::jsonb)
      from public.hangman_room_word_guesses g join public.profiles pr on pr.id=g.player_id
      where g.room_id=p_room_id),
    'word_history',(select coalesce(jsonb_agg(jsonb_build_object(
      'round_number',h.round_number,'word',h.secret_word,'category',h.category,'definition',h.definition,
      'winner_id',h.winner_id,'winner_name',coalesce(pr.display_name,'Bulunamadı'),
      'guess_count',h.guess_count,'wrong_guesses',h.wrong_guesses,
      'duration_seconds',h.duration_seconds,'solved',h.winner_id is not null,
      'finished_at',h.finished_at
    ) order by h.round_number),'[]'::jsonb)
      from private.hangman_room_round_history h left join public.profiles pr on pr.id=h.winner_id
      where h.room_id=p_room_id),
    'round_reveal',case when v_room.round_reveal_until is not null then (
      select jsonb_build_object(
        'round_number',h.round_number,'word',h.secret_word,'category',h.category,
        'definition',h.definition,'solved',h.winner_id is not null,
        'winner_name',coalesce(pr.display_name,'Bulunamadı')
      )
      from private.hangman_room_round_history h
      left join public.profiles pr on pr.id=h.winner_id
      where h.room_id=p_room_id and h.round_number=v_room.current_round
      order by h.finished_at desc limit 1
    ) else null end,
    'active_player_id',v_player,
    'secret_revealed',v_room.status='finished' or v_room.round_reveal_until is not null
  );
end;
$function$
;

revoke all on function private.submit_hangman_action(uuid,text,text) from public,anon,authenticated;
grant execute on function private.submit_hangman_action(uuid,text,text) to authenticated;
