-- Give both live game modes a server-enforced total duration, separate from each turn timer.
alter table public.word_chain_rooms
  add column if not exists game_deadline_at timestamptz,
  add column if not exists game_paused_remaining_ms integer;

alter table public.word_chain_rooms
  drop constraint if exists word_chain_rooms_total_duration_seconds_check;
alter table public.word_chain_rooms
  add constraint word_chain_rooms_total_duration_seconds_check
  check (total_duration_seconds between 60 and 7200);

drop function if exists public.create_word_chain_room(text,integer,text,integer,integer,boolean,text);
create function public.create_word_chain_room(
  p_title text,
  p_max_players integer,
  p_chain_seed_word text,
  p_turn_duration_seconds integer default 10,
  p_points_per_word integer default 10,
  p_require_unique_words boolean default true,
  p_rules text default '',
  p_total_duration_seconds integer default 600
) returns jsonb
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_code text;
  v_seed text;
begin
  if auth.uid() is null then raise exception 'Oda oluşturmak için giriş yapmalısın.'; end if;
  if p_max_players not between 2 and 50 then raise exception 'Oyuncu sayısı 2–50 arasında olmalı.'; end if;
  if p_turn_duration_seconds is not null and p_turn_duration_seconds not between 3 and 300 then
    raise exception 'Tur süresi 3–300 saniye arasında olmalı veya süresiz seçilmeli.';
  end if;
  if p_total_duration_seconds not between 60 and 7200 then
    raise exception 'Toplam oyun süresi 60–7200 saniye arasında olmalı.';
  end if;
  if p_points_per_word not between 0 and 1000 then raise exception 'Kelime puanı 0–1000 arasında olmalı.'; end if;
  if char_length(coalesce(p_rules,''))>1000 then raise exception 'Kurallar en fazla 1000 karakter olabilir.'; end if;

  v_seed:=btrim(coalesce(p_chain_seed_word,''));
  if v_seed='' or char_length(v_seed)>40 or v_seed !~ '^[[:alpha:]]+$' then
    raise exception 'Başlangıç kelimesi yalnızca harflerden oluşan, 1–40 karakterlik tek kelime olmalı.';
  end if;
  if not exists (
    select 1 from public.word_chain_dictionary_cache d
    where d.normalized_word=private.normalize_word_chain_word(v_seed)
      and d.is_valid=true and d.expires_at>now()
  ) then
    raise exception 'Başlangıç kelimesi TDK Güncel Türkçe Sözlükte doğrulanmalı.';
  end if;

  loop
    v_code:=upper(substr(encode(extensions.gen_random_bytes(8),'hex'),1,6));
    exit when not exists(select 1 from public.word_chain_rooms where invite_code=v_code);
  end loop;

  insert into public.word_chain_rooms(
    invite_code,title,moderator_id,status,total_duration_seconds,words_per_player,
    points_per_word,require_unique_words,rules,max_players,chain_seed_word,turn_duration_seconds
  ) values (
    v_code,coalesce(nullif(btrim(p_title),''),'Canlı Kelime Zinciri'),auth.uid(),'waiting',
    p_total_duration_seconds,500,p_points_per_word,coalesce(p_require_unique_words,true),coalesce(p_rules,''),
    p_max_players,v_seed,p_turn_duration_seconds
  ) returning * into v_room;

  insert into public.word_chain_room_players(room_id,user_id,position)
  values(v_room.id,auth.uid(),1);
  return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code);
end;
$$;
revoke all on function public.create_word_chain_room(text,integer,text,integer,integer,boolean,text,integer) from public,anon;
grant execute on function public.create_word_chain_room(text,integer,text,integer,integer,boolean,text,integer) to authenticated;

drop function if exists public.create_story_chain_room(text,text,integer);
create function public.create_story_chain_room(
  p_title text,
  p_topic text,
  p_turn_duration_seconds integer default 60,
  p_total_duration_seconds integer default 600
) returns jsonb
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_code text;
  v_topic text;
begin
  if auth.uid() is null then raise exception 'Hikâye odası oluşturmak için giriş yapmalısın.'; end if;
  v_topic:=btrim(coalesce(p_topic,''));
  if char_length(v_topic)<10 or char_length(v_topic)>500 then
    raise exception 'Hikâye konusu 10–500 karakter arasında olmalı.';
  end if;
  if p_turn_duration_seconds not between 10 and 300 then
    raise exception 'Oyuncu başına süre 10–300 saniye arasında olmalı.';
  end if;
  if p_total_duration_seconds not between 60 and 7200 then
    raise exception 'Toplam oyun süresi 60–7200 saniye arasında olmalı.';
  end if;

  loop
    v_code:=upper(substr(encode(extensions.gen_random_bytes(8),'hex'),1,6));
    exit when not exists(select 1 from public.word_chain_rooms where invite_code=v_code);
  end loop;

  insert into public.word_chain_rooms(
    invite_code,title,moderator_id,status,total_duration_seconds,words_per_player,
    points_per_word,require_unique_words,rules,max_players,chain_seed_word,
    turn_duration_seconds,game_mode,topic,current_slot,current_turn_position,current_round
  ) values (
    v_code,coalesce(nullif(btrim(p_title),''),'Hikâye Zinciri'),auth.uid(),'waiting',
    p_total_duration_seconds,500,0,false,'Dört oyuncu sırayla konuya bağlı bir hikâye bölümü yazar.',
    4,'hikâye',p_turn_duration_seconds,'story_chain',v_topic,0,1,1
  ) returning * into v_room;

  insert into public.word_chain_room_players(room_id,user_id,position)
  values(v_room.id,auth.uid(),1);
  return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code);
end;
$$;
revoke all on function public.create_story_chain_room(text,text,integer,integer) from public,anon;
grant execute on function public.create_story_chain_room(text,text,integer,integer) to authenticated;

create or replace function private.advance_word_chain_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_deadline timestamptz;
  v_next_position integer;
  v_next_round integer;
  v_guard integer:=0;
begin
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then return; end if;

  -- The total game clock is authoritative and applies even when turn timers are unlimited.
  if v_room.game_deadline_at is not null and now()>=v_room.game_deadline_at then
    update public.word_chain_rooms
    set status='finished',finished_at=now(),game_deadline_at=null,
        game_paused_remaining_ms=null,turn_deadline_at=null,current_deadline_at=null,
        turn_paused_remaining_ms=null,paused_remaining_ms=null,updated_at=now()
    where id=p_room_id;
    return;
  end if;

  if v_room.turn_duration_seconds is null or v_room.turn_deadline_at is null then return; end if;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  if v_count<2 then
    update public.word_chain_rooms
    set status='finished',finished_at=now(),game_deadline_at=null,
        turn_deadline_at=null,current_deadline_at=null,updated_at=now()
    where id=p_room_id;
    return;
  end if;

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
$$;
revoke all on function private.advance_word_chain_room(uuid) from public,anon,authenticated;

create or replace function public.start_word_chain_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path=public,private
as $$
declare v_room public.word_chain_rooms%rowtype; v_count integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id<>auth.uid() then raise exception 'Oyunu yalnızca moderatör başlatabilir.'; end if;
  if v_room.status<>'waiting' then raise exception 'Oyun yalnızca bekleme odasından başlatılabilir.'; end if;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  if v_count<>v_room.max_players then
    raise exception 'Oyunu başlatmak için seçilen oyuncu sayısı tamamlanmalı (% / %).',v_count,v_room.max_players;
  end if;
  update public.word_chain_rooms
  set status='running',started_at=now(),game_deadline_at=now()+make_interval(secs=>total_duration_seconds),
      game_paused_remaining_ms=null,current_slot=0,current_turn_position=1,current_round=1,
      turn_started_at=now(),
      turn_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      current_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      turn_paused_remaining_ms=null,paused_remaining_ms=null,updated_at=now()
  where id=p_room_id;
end;
$$;
revoke all on function public.start_word_chain_room(uuid) from public,anon;
grant execute on function public.start_word_chain_room(uuid) to authenticated;

create or replace function public.pause_word_chain_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path=public,private
as $$
declare v_room public.word_chain_rooms%rowtype;
begin
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id is distinct from auth.uid() then raise exception 'Oyunu yalnızca moderatör duraklatabilir.'; end if;
  if v_room.status<>'running' then raise exception 'Yalnızca devam eden oyun duraklatılabilir.'; end if;
  if v_room.game_deadline_at is not null and now()>=v_room.game_deadline_at then
    update public.word_chain_rooms set status='finished',finished_at=now(),game_deadline_at=null,turn_deadline_at=null,current_deadline_at=null,updated_at=now() where id=p_room_id;
    return;
  end if;
  update public.word_chain_rooms
  set turn_paused_remaining_ms=case when turn_deadline_at is null then null else greatest(0,floor(extract(epoch from (turn_deadline_at-now()))*1000)::integer) end,
      paused_remaining_ms=case when turn_deadline_at is null then null else greatest(0,floor(extract(epoch from (turn_deadline_at-now()))*1000)::integer) end,
      game_paused_remaining_ms=case when game_deadline_at is null then null else greatest(0,floor(extract(epoch from (game_deadline_at-now()))*1000)::integer) end,
      status='paused',game_deadline_at=null,turn_deadline_at=null,current_deadline_at=null,updated_at=now()
  where id=p_room_id;
end;
$$;
revoke all on function public.pause_word_chain_room(uuid) from public,anon;
grant execute on function public.pause_word_chain_room(uuid) to authenticated;

create or replace function public.resume_word_chain_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path=public,private
as $$
declare v_room public.word_chain_rooms%rowtype;
begin
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id is distinct from auth.uid() then raise exception 'Oyunu yalnızca moderatör sürdürebilir.'; end if;
  if v_room.status<>'paused' then raise exception 'Oyun duraklatılmış değil.'; end if;
  update public.word_chain_rooms
  set status='running',turn_started_at=now(),
      game_deadline_at=case when game_paused_remaining_ms is null then null else now()+make_interval(secs=>game_paused_remaining_ms/1000.0) end,
      turn_deadline_at=case when turn_duration_seconds is null or turn_paused_remaining_ms is null then null else now()+make_interval(secs=>turn_paused_remaining_ms/1000.0) end,
      current_deadline_at=case when turn_duration_seconds is null or turn_paused_remaining_ms is null then null else now()+make_interval(secs=>turn_paused_remaining_ms/1000.0) end,
      game_paused_remaining_ms=null,turn_paused_remaining_ms=null,paused_remaining_ms=null,updated_at=now()
  where id=p_room_id;
end;
$$;
revoke all on function public.resume_word_chain_room(uuid) from public,anon;
grant execute on function public.resume_word_chain_room(uuid) to authenticated;

create or replace function public.end_word_chain_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path=public,private
as $$
begin
  update public.word_chain_rooms
  set status='finished',finished_at=now(),game_deadline_at=null,game_paused_remaining_ms=null,
      turn_deadline_at=null,current_deadline_at=null,updated_at=now()
  where id=p_room_id and moderator_id=auth.uid() and status in ('waiting','running','paused');
  if not found then raise exception 'Oyunu bitirme yetkin yok veya oyun zaten sona ermiş.'; end if;
end;
$$;
revoke all on function public.end_word_chain_room(uuid) from public,anon;
grant execute on function public.end_word_chain_room(uuid) to authenticated;
