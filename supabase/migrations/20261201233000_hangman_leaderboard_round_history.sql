-- Multi-round Hangman, persistent word history and competitive player statistics.
alter table public.hangman_rooms
  add column if not exists current_round integer not null default 0,
  add column if not exists total_rounds integer not null default 5;

alter table public.hangman_room_guesses
  add column if not exists round_number integer not null default 1;

alter table public.hangman_room_guesses
  drop constraint if exists hangman_room_guesses_room_id_letter_key;
alter table public.hangman_room_guesses
  add constraint hangman_room_guesses_room_round_letter_key unique(room_id,round_number,letter);

create index if not exists hangman_room_guesses_room_round_idx
  on public.hangman_room_guesses(room_id,round_number,id);

create table if not exists private.hangman_room_round_history (
  room_id uuid not null references public.hangman_rooms(id) on delete cascade,
  round_number integer not null,
  secret_word text not null,
  category text not null,
  winner_id uuid references public.profiles(id) on delete set null,
  guess_count integer not null default 0,
  wrong_guesses integer not null default 0,
  duration_seconds integer not null default 0,
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  primary key(room_id,round_number)
);
revoke all on private.hangman_room_round_history from anon,authenticated;

-- Keep the original two-argument client contract working during rollout.
create or replace function public.create_hangman_room(p_title text default 'Adam Asmaca',p_max_players integer default 4)
returns jsonb language plpgsql security definer set search_path=public,private,extensions as $$
begin
  return public.create_hangman_room(p_title,p_max_players,5);
end $$;

create or replace function public.create_hangman_room(p_title text,p_max_players integer,p_total_rounds integer)
returns jsonb language plpgsql security definer set search_path=public,private,extensions as $$
declare v_room public.hangman_rooms%rowtype; v_code text;
begin
  if auth.uid() is null then raise exception 'Oda oluşturmak için giriş yapmalısın.'; end if;
  if p_max_players not between 2 and 8 then raise exception 'Oyuncu sayısı 2–8 arasında olmalı.'; end if;
  if p_total_rounds not in (3,5,10) then raise exception 'Oyun 3, 5 veya 10 kelimelik olabilir.'; end if;
  loop
    v_code:=upper(substr(encode(extensions.gen_random_bytes(8),'hex'),1,6));
    exit when not exists(select 1 from public.hangman_rooms where invite_code=v_code);
  end loop;
  insert into public.hangman_rooms(invite_code,title,moderator_id,max_players,total_rounds,current_round)
  values(v_code,coalesce(nullif(btrim(p_title),''),'Adam Asmaca'),auth.uid(),p_max_players,p_total_rounds,0)
  returning * into v_room;
  insert into public.hangman_room_players(room_id,user_id,position) values(v_room.id,auth.uid(),1);
  return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code);
end $$;

create or replace function public.start_hangman_room(p_room_id uuid)
returns void language plpgsql security definer set search_path=public,private as $$
declare v_room public.hangman_rooms%rowtype; v_word private.hangman_dictionary%rowtype; v_count integer;
begin
  select * into v_room from public.hangman_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id is distinct from auth.uid() then raise exception 'Oyunu yalnızca kurucusu başlatabilir.'; end if;
  if v_room.status<>'waiting' then raise exception 'Oyun zaten başlatılmış veya bitmiş.'; end if;
  select count(*)::integer into v_count from public.hangman_room_players where room_id=p_room_id;
  if v_count<2 then raise exception 'Oyunu başlatmak için en az iki oyuncu gerekli.'; end if;
  select * into v_word from private.hangman_dictionary
  where is_active and char_length(word) between 4 and 12
  order by random() limit 1;
  if not found then raise exception 'Sözlükte kullanılabilir kelime bulunamadı.'; end if;
  insert into private.hangman_room_secrets(room_id,secret_word,category,guessed_letters)
  values(p_room_id,v_word.word,v_word.category,'{}')
  on conflict(room_id) do update set secret_word=excluded.secret_word,category=excluded.category,guessed_letters='{}';
  update public.hangman_rooms
  set status='running',started_at=now(),finished_at=null,wrong_guesses=0,
      current_turn_position=1,current_round=1,winner_id=null
  where id=p_room_id;
end $$;

create or replace function public.get_hangman_room_status(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare v_room public.hangman_rooms%rowtype; v_secret private.hangman_room_secrets%rowtype; v_player uuid;
begin
  if auth.uid() is null or not exists(select 1 from public.hangman_room_players where room_id=p_room_id and user_id=auth.uid()) then
    raise exception 'Bu oyun odasına erişimin yok.';
  end if;
  select * into v_room from public.hangman_rooms where id=p_room_id;
  if not found then raise exception 'Oyun odası bulunamadı.'; end if;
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
      'current_round',v_room.current_round,'total_rounds',v_room.total_rounds
    ),
    'masked_word',case when v_room.status='finished' then v_secret.secret_word
      else (select string_agg(case when upper(ch)=any(v_secret.guessed_letters) then ch else '_' end,' ' order by ord)
        from regexp_split_to_table(v_secret.secret_word,'') with ordinality as x(ch,ord) where ch<>'') end,
    'category',v_secret.category,
    'guessed_letters',to_jsonb(coalesce(v_secret.guessed_letters,'{}')),
    'players',(select coalesce(jsonb_agg(
      jsonb_build_object(
        'user_id',p.user_id,'display_name',coalesce(pr.display_name,'Oyuncu'),
        'position',p.position,'score',p.score,
        'solved_words',(select count(*)::integer from private.hangman_room_round_history h where h.room_id=p_room_id and h.winner_id=p.user_id),
        'correct_letters',(select count(*)::integer from public.hangman_room_guesses g where g.room_id=p_room_id and g.player_id=p.user_id and g.is_correct),
        'wrong_letters',(select count(*)::integer from public.hangman_room_guesses g where g.room_id=p_room_id and g.player_id=p.user_id and not g.is_correct),
        'total_guesses',(select count(*)::integer from public.hangman_room_guesses g where g.room_id=p_room_id and g.player_id=p.user_id),
        'best_solve_seconds',(select min(h.duration_seconds) from private.hangman_room_round_history h where h.room_id=p_room_id and h.winner_id=p.user_id)
      ) order by p.position),'[]'::jsonb)
      from public.hangman_room_players p join public.profiles pr on pr.id=p.user_id where p.room_id=p_room_id),
    'guesses',(select coalesce(jsonb_agg(jsonb_build_object(
      'letter',g.letter,'is_correct',g.is_correct,'player_id',g.player_id,
      'display_name',coalesce(pr.display_name,'Oyuncu'),'created_at',g.created_at,
      'round_number',g.round_number
    ) order by g.id),'[]'::jsonb)
      from public.hangman_room_guesses g join public.profiles pr on pr.id=g.player_id where g.room_id=p_room_id),
    'word_history',(select coalesce(jsonb_agg(jsonb_build_object(
      'round_number',h.round_number,'word',h.secret_word,'category',h.category,
      'winner_id',h.winner_id,'winner_name',coalesce(pr.display_name,'Bulunamadı'),
      'guess_count',h.guess_count,'wrong_guesses',h.wrong_guesses,
      'duration_seconds',h.duration_seconds,'solved',h.winner_id is not null,
      'finished_at',h.finished_at
    ) order by h.round_number),'[]'::jsonb)
      from private.hangman_room_round_history h left join public.profiles pr on pr.id=h.winner_id where h.room_id=p_room_id),
    'active_player_id',v_player,
    'secret_revealed',v_room.status='finished'
  );
end $$;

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
        current_turn_position=v_next_position,started_at=now(),winner_id=null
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
    update public.hangman_rooms set wrong_guesses=v_wrong where id=p_room_id;
    select count(*)::integer into v_player_count from public.hangman_room_players where room_id=p_room_id;
    v_next_position:=v_room.current_turn_position+1;
    if v_next_position>v_player_count then v_next_position:=1; end if;
    update public.hangman_rooms set current_turn_position=v_next_position where id=p_room_id;
  end if;

  return jsonb_build_object(
    'correct',v_correct,'finished',(v_room.current_round=v_room.total_rounds and v_round_finished),
    'round_finished',v_round_finished,'round_number',v_room.current_round,'points_awarded',v_points
  );
end $$;

revoke all on function public.create_hangman_room(text,integer,integer) from public,anon;
grant execute on function public.create_hangman_room(text,integer,integer) to authenticated;
