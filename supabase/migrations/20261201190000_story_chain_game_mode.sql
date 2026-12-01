-- Add a four-player timed collaborative story mode alongside the existing word-chain game.
alter table public.word_chain_rooms
  add column if not exists game_mode text not null default 'word_chain',
  add column if not exists topic text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.word_chain_rooms'::regclass
      and conname='word_chain_rooms_game_mode_check'
  ) then
    alter table public.word_chain_rooms
      add constraint word_chain_rooms_game_mode_check
      check (game_mode in ('word_chain','story_chain'));
  end if;
end;
$$;

create or replace function public.create_story_chain_room(
  p_title text,
  p_topic text,
  p_turn_duration_seconds integer default 60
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
  if auth.uid() is null then
    raise exception 'Hikâye odası oluşturmak için giriş yapmalısın.';
  end if;

  v_topic:=btrim(coalesce(p_topic,''));
  if char_length(v_topic)<10 or char_length(v_topic)>500 then
    raise exception 'Hikâye konusu 10–500 karakter arasında olmalı.';
  end if;
  if p_turn_duration_seconds not between 10 and 300 then
    raise exception 'Oyuncu başına süre 10–300 saniye arasında olmalı.';
  end if;

  loop
    v_code:=upper(substr(encode(gen_random_bytes(8),'hex'),1,6));
    exit when not exists(select 1 from public.word_chain_rooms where invite_code=v_code);
  end loop;

  insert into public.word_chain_rooms(
    invite_code,title,moderator_id,status,total_duration_seconds,words_per_player,
    points_per_word,require_unique_words,rules,max_players,chain_seed_word,
    turn_duration_seconds,game_mode,topic,current_slot,current_turn_position,current_round
  ) values (
    v_code,coalesce(nullif(btrim(p_title),''),'Hikâye Zinciri'),auth.uid(),'waiting',
    1800,500,0,false,'Dört oyuncu sırayla konuya bağlı bir hikâye bölümü yazar.',
    4,'hikâye',p_turn_duration_seconds,'story_chain',v_topic,0,1,1
  ) returning * into v_room;

  insert into public.word_chain_room_players(room_id,user_id,position)
  values(v_room.id,auth.uid(),1);

  return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code);
end;
$$;
revoke all on function public.create_story_chain_room(text,text,integer) from public,anon;
grant execute on function public.create_story_chain_room(text,text,integer) to authenticated;

create or replace function public.submit_story_chain_contribution(
  p_room_id uuid,
  p_text text
) returns jsonb
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_player_id uuid;
  v_text text;
  v_word_count integer;
  v_turn_number integer;
  v_slot integer;
  v_next integer;
  v_round integer;
begin
  if auth.uid() is null then
    raise exception 'Önce giriş yapmalısın.';
  end if;

  perform private.advance_word_chain_room(p_room_id);
  select * into v_room
  from public.word_chain_rooms
  where id=p_room_id
  for update;

  if not found or v_room.game_mode<>'story_chain' or v_room.status<>'running' then
    raise exception 'Bu oda şu anda hikâye katkısı kabul etmiyor.';
  end if;

  select count(*)::integer into v_count
  from public.word_chain_room_players
  where room_id=p_room_id;

  if v_count<>4 or v_room.max_players<>4 then
    raise exception 'Hikâye Zinciri tam dört oyuncuyla oynanır.';
  end if;

  select user_id into v_player_id
  from public.word_chain_room_players
  where room_id=p_room_id and position=v_room.current_turn_position;

  if v_player_id is distinct from auth.uid() then
    raise exception 'Şu an başka bir yazarın sırası.';
  end if;

  if v_room.turn_deadline_at is not null and now()>=v_room.turn_deadline_at then
    raise exception 'Süren doldu; sıra sonraki yazara geçti.';
  end if;

  v_text:=btrim(coalesce(p_text,''));
  v_word_count:=case when v_text='' then 0 else cardinality(regexp_split_to_array(v_text,'\s+')) end;
  if char_length(v_text)<40 or char_length(v_text)>2000 or v_word_count<8 or v_word_count>250 then
    raise exception 'Hikâye katkısı 8–250 kelime ve 40–2000 karakter arasında olmalı.';
  end if;

  v_turn_number:=(v_room.current_round-1)*v_count+v_room.current_turn_position;
  if exists(
    select 1 from public.word_chain_room_entries
    where room_id=p_room_id and turn_number=v_turn_number
  ) then
    raise exception 'Bu tur için hikâye katkısı zaten gönderilmiş.';
  end if;

  v_slot:=v_room.current_slot+1;
  insert into public.word_chain_room_entries(
    room_id,slot_number,player_id,player_word_number,word,points,submitted_at,turn_number,word_index_in_turn
  ) values (
    p_room_id,v_slot,auth.uid(),v_turn_number,v_text,0,now(),v_turn_number,1
  );

  select count(*)::integer into v_count
  from public.word_chain_room_players
  where room_id=p_room_id;
  v_next:=v_room.current_turn_position+1;
  v_round:=v_room.current_round;
  if v_next>v_count then
    v_next:=1;
    v_round:=v_round+1;
  end if;

  update public.word_chain_rooms
  set current_slot=v_slot,
      current_turn_position=v_next,
      current_round=v_round,
      turn_started_at=now(),
      turn_deadline_at=now()+make_interval(secs=>turn_duration_seconds),
      current_deadline_at=now()+make_interval(secs=>turn_duration_seconds),
      updated_at=now()
  where id=p_room_id;

  return jsonb_build_object('accepted',true,'slot',v_slot,'turn_number',v_turn_number,'next_position',v_next,'next_round',v_round);
end;
$$;
revoke all on function public.submit_story_chain_contribution(uuid,text) from public,anon;
grant execute on function public.submit_story_chain_contribution(uuid,text) to authenticated;
