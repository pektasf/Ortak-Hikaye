-- Add an explicit participant count to independent live word-chain rooms.
alter table public.word_chain_rooms
  add column if not exists max_players integer not null default 50
  check (max_players between 2 and 600);

-- Keep already-created waiting rooms usable without forcing them to fill the old
-- implicit capacity of 50 players.
update public.word_chain_rooms r
set max_players = greatest(2, (select count(*)::integer
  from public.word_chain_room_players p where p.room_id = r.id));

drop function if exists public.create_word_chain_room(text,integer,integer,integer,boolean,text);

create or replace function public.create_word_chain_room(
  p_title text,
  p_total_duration_seconds integer,
  p_words_per_player integer,
  p_points_per_word integer default 10,
  p_require_unique_words boolean default true,
  p_rules text default '',
  p_max_players integer default 4
) returns jsonb
language plpgsql security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_code text;
  v_max_by_time integer;
begin
  if auth.uid() is null then raise exception 'Oda oluşturmak için giriş yapmalısın.'; end if;
  if p_total_duration_seconds not between 30 and 1800 then
    raise exception 'Oyun süresi 30 saniye ile 30 dakika arasında olmalı.';
  end if;
  if p_words_per_player not between 1 and 500 then
    raise exception 'Oyuncu başına kelime sayısı 1–500 arasında olmalı.';
  end if;
  if p_points_per_word not between 0 and 1000 then
    raise exception 'Kelime puanı 0–1000 arasında olmalı.';
  end if;
  if char_length(coalesce(p_rules,'')) > 1000 then
    raise exception 'Kurallar en fazla 1000 karakter olabilir.';
  end if;

  v_max_by_time := floor((p_total_duration_seconds * 1000.0) / (3000 * p_words_per_player))::integer;
  if p_max_players not between 2 and least(600, v_max_by_time) then
    raise exception 'Bu oyun süresi ve kelime sayısı için oyuncu sayısı 2–% arasında olmalı.', least(600, v_max_by_time);
  end if;

  loop
    v_code := upper(substr(encode(gen_random_bytes(8),'hex'),1,6));
    exit when not exists(select 1 from public.word_chain_rooms where invite_code=v_code);
  end loop;

  insert into public.word_chain_rooms(
    invite_code,title,moderator_id,total_duration_seconds,words_per_player,
    points_per_word,require_unique_words,rules,max_players
  )
  values(
    v_code,coalesce(nullif(btrim(p_title),''),'Canlı Kelime Zinciri'),auth.uid(),
    p_total_duration_seconds,p_words_per_player,p_points_per_word,
    coalesce(p_require_unique_words,true),coalesce(p_rules,''),p_max_players
  )
  returning * into v_room;

  insert into public.word_chain_room_players(room_id,user_id,position)
  values(v_room.id,auth.uid(),1);

  return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code);
end;
$$;

revoke all on function public.create_word_chain_room(text,integer,integer,integer,boolean,text,integer) from public,anon;
grant execute on function public.create_word_chain_room(text,integer,integer,integer,boolean,text,integer) to authenticated;

create or replace function public.join_word_chain_room(p_invite_code text)
returns uuid
language plpgsql security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_position integer;
begin
  if auth.uid() is null then raise exception 'Odaya katılmak için giriş yapmalısın.'; end if;

  select * into v_room
  from public.word_chain_rooms
  where invite_code=upper(btrim(p_invite_code))
  for update;

  if not found then raise exception 'Davet kodu geçersiz.'; end if;

  if exists(select 1 from public.word_chain_room_players
    where room_id=v_room.id and user_id=auth.uid()) then
    return v_room.id;
  end if;

  if v_room.status <> 'waiting' then
    raise exception 'Bu oyun başlamış veya sona ermiş; yeni oyuncu katılamaz.';
  end if;

  select coalesce(max(position),0)+1 into v_position
  from public.word_chain_room_players where room_id=v_room.id;

  if v_position > v_room.max_players then
    raise exception 'Bu oyun odası belirlenen oyuncu sayısına ulaştı.';
  end if;

  insert into public.word_chain_room_players(room_id,user_id,position)
  values(v_room.id,auth.uid(),v_position);

  return v_room.id;
end;
$$;

revoke all on function public.join_word_chain_room(text) from public,anon;
grant execute on function public.join_word_chain_room(text) to authenticated;

create or replace function public.start_word_chain_room(p_room_id uuid)
returns void
language plpgsql security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_slots integer;
  v_slot_ms numeric;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;

  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id<>auth.uid() then
    raise exception 'Oyunu yalnızca moderatör başlatabilir.';
  end if;
  if v_room.status<>'waiting' then
    raise exception 'Oyun yalnızca bekleme odasından başlatılabilir.';
  end if;

  select count(*) into v_count
  from public.word_chain_room_players where room_id=p_room_id;

  if v_count <> v_room.max_players then
    raise exception 'Oyunu başlatmak için seçilen oyuncu sayısı tamamlanmalı (% / %).', v_count, v_room.max_players;
  end if;

  v_slots:=v_count*v_room.words_per_player;
  v_slot_ms:=v_room.total_duration_seconds*1000::numeric/v_slots;
  if v_slot_ms<3000 then
    raise exception 'Bu ayarlarda kelime başına süre 3 saniyenin altında. Oyuncu veya kelime sayısını azalt ya da oyun süresini artır.';
  end if;

  update public.word_chain_rooms
  set status='running',started_at=now(),current_slot=0,
    current_deadline_at=private.word_chain_slot_deadline(now(),v_room.total_duration_seconds,1,v_slots),
    updated_at=now()
  where id=p_room_id;
end;
$$;

revoke all on function public.start_word_chain_room(uuid) from public,anon;
grant execute on function public.start_word_chain_room(uuid) to authenticated;
