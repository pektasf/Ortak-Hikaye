-- Allow one extra consecutive guess after a correct letter.
-- The room-level counter is reset when the turn passes or a new round begins.
alter table public.hangman_rooms
  add column if not exists consecutive_guesses integer not null default 0
  check (consecutive_guesses between 0 and 1);

create or replace function public.guess_hangman_letter(p_room_id uuid,p_letter text)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare
  v_room public.hangman_rooms%rowtype;
  v_secret private.hangman_room_secrets%rowtype;
  v_next_word private.hangman_dictionary%rowtype;
  v_letter text;
  v_correct boolean;
  v_won boolean;
  v_round_finished boolean;
  v_next_position integer;
  v_player_count integer;
  v_wrong integer;
  v_guess_count integer;
  v_duration integer;
  v_points integer:=0;
  v_champion uuid;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  select * into v_room from public.hangman_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun şu anda harf tahmini kabul etmiyor.'; end if;
  if not exists(select 1 from public.hangman_room_players where room_id=p_room_id and position=v_room.current_turn_position and user_id=auth.uid()) then
    raise exception 'Şu an başka bir oyuncunun sırası.';
  end if;

  v_letter:=upper(btrim(coalesce(p_letter,'')));
  if char_length(v_letter)<>1 or v_letter !~ '^[A-ZÇĞİÖŞÜ]$' then raise exception 'Tek bir Türkçe harf seçmelisin.'; end if;
  select * into v_secret from private.hangman_room_secrets where room_id=p_room_id for update;
  if v_letter=any(v_secret.guessed_letters) then raise exception 'Bu harf zaten tahmin edildi.'; end if;

  v_correct:=position(v_letter in upper(v_secret.secret_word))>0;
  update private.hangman_room_secrets
    set guessed_letters=array_append(guessed_letters,v_letter)
    where room_id=p_room_id;
  insert into public.hangman_room_guesses(room_id,player_id,letter,is_correct,round_number)
    values(p_room_id,auth.uid(),v_letter,v_correct,v_room.current_round);

  if v_correct then
    update public.hangman_room_players set score=score+1 where room_id=p_room_id and user_id=auth.uid();
    v_points:=1;
  end if;

  v_wrong:=v_room.wrong_guesses+case when v_correct then 0 else 1 end;
  select bool_and(upper(ch)=any(array_append(v_secret.guessed_letters,v_letter)))
    into v_won from regexp_split_to_table(v_secret.secret_word,'') as x(ch) where ch<>'';
  v_round_finished:=coalesce(v_won,false) or v_wrong>=6;

  if v_round_finished then
    select count(*)::integer into v_guess_count from public.hangman_room_guesses
      where room_id=p_room_id and round_number=v_room.current_round;
    v_duration:=greatest(0,floor(extract(epoch from (now()-v_room.started_at)))::integer);
    if coalesce(v_won,false) then
      v_points:=v_points+8+greatest(0,5-floor(v_duration/30.0)::integer);
      update public.hangman_room_players set score=score+(v_points-case when v_correct then 1 else 0 end)
        where room_id=p_room_id and user_id=auth.uid();
    end if;
    insert into private.hangman_room_round_history(
      room_id,round_number,secret_word,category,winner_id,guess_count,
      wrong_guesses,duration_seconds,started_at,finished_at
    ) values(
      p_room_id,v_room.current_round,v_secret.secret_word,v_secret.category,
      case when v_won then auth.uid() else null end,v_guess_count,
      v_wrong,v_duration,v_room.started_at,now()
    );

    if v_room.current_round<v_room.total_rounds then
      select * into v_next_word from private.hangman_dictionary d
      where d.is_active and char_length(d.word) between 4 and 12
        and not exists(select 1 from private.hangman_room_round_history h where h.room_id=p_room_id and h.secret_word=d.word)
      order by random() limit 1;
      if not found then raise exception 'Sözlükte yeni tur için yeterli kelime kalmadı.'; end if;
      update private.hangman_room_secrets set secret_word=v_next_word.word,category=v_next_word.category,guessed_letters='{}'
        where room_id=p_room_id;
      select count(*)::integer into v_player_count from public.hangman_room_players where room_id=p_room_id;
      v_next_position:=v_room.current_turn_position+1;
      if v_next_position>v_player_count then v_next_position:=1; end if;
      update public.hangman_rooms set current_round=current_round+1,wrong_guesses=0,
        current_turn_position=v_next_position,consecutive_guesses=0,started_at=now(),winner_id=null
        where id=p_room_id;
    else
      select p.user_id into v_champion
      from public.hangman_room_players p
      left join (select winner_id,count(*)::integer as solved from private.hangman_room_round_history
        where room_id=p_room_id and winner_id is not null group by winner_id) h on h.winner_id=p.user_id
      left join (select player_id,count(*)::integer as correct from public.hangman_room_guesses
        where room_id=p_room_id and is_correct group by player_id) g on g.player_id=p.user_id
      where p.room_id=p_room_id
      order by p.score desc,coalesce(h.solved,0) desc,coalesce(g.correct,0) desc,p.position asc
      limit 1;
      update public.hangman_rooms set status='finished',finished_at=now(),winner_id=v_champion,
        wrong_guesses=v_wrong where id=p_room_id;
    end if;
  else
    select count(*)::integer into v_player_count from public.hangman_room_players where room_id=p_room_id;
    if v_correct and coalesce(v_room.consecutive_guesses,0)=0 then
      -- First correct guess grants exactly one extra consecutive guess.
      update public.hangman_rooms set wrong_guesses=v_wrong,consecutive_guesses=1 where id=p_room_id;
    else
      -- A wrong guess, or the player's second consecutive guess, passes the turn.
      v_next_position:=v_room.current_turn_position+1;
      if v_next_position>v_player_count then v_next_position:=1; end if;
      update public.hangman_rooms set wrong_guesses=v_wrong,
        current_turn_position=v_next_position,consecutive_guesses=0 where id=p_room_id;
    end if;
  end if;

  return jsonb_build_object(
    'correct',v_correct,'finished',(v_room.current_round=v_room.total_rounds and v_round_finished),
    'round_finished',v_round_finished,'round_number',v_room.current_round,'points_awarded',v_points
  );
end $$;


revoke all on function public.guess_hangman_letter(uuid,text) from public,anon;
grant execute on function public.guess_hangman_letter(uuid,text) to authenticated;
