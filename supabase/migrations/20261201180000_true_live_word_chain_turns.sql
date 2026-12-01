-- Convert the independent room into a true multi-word, timed-or-unlimited word-chain game.
-- Normalize Turkish dotted/dotless I and other Turkish letters consistently,
-- regardless of the database's default collation.
create or replace function private.normalize_word_chain_word(p_word text)
returns text
language sql
immutable
set search_path=pg_catalog
as $$
  select lower(translate(normalize(coalesce(p_word,''),NFC),'İIÇĞÖŞÜ','iıçğöşü'));
$;
revoke all on function private.normalize_word_chain_word(text) from public,anon,authenticated;

-- TDK dictionary cache: only the trusted Edge Function service role can access it.
create table if not exists public.word_chain_dictionary_cache (
  normalized_word text primary key,
  is_valid boolean not null,
  provider text not null default 'TDK Güncel Türkçe Sözlük',
  checked_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table public.word_chain_dictionary_cache enable row level security;
revoke all on public.word_chain_dictionary_cache from anon,authenticated;
grant all on public.word_chain_dictionary_cache to service_role;


alter table public.word_chain_rooms
  add column if not exists chain_seed_word text not null default 'başlangıç',
  add column if not exists turn_duration_seconds integer,
  add column if not exists current_turn_position integer not null default 1,
  add column if not exists current_round integer not null default 1,
  add column if not exists turn_started_at timestamptz,
  add column if not exists turn_deadline_at timestamptz,
  add column if not exists turn_paused_remaining_ms integer;

alter table public.word_chain_rooms
  drop constraint if exists word_chain_rooms_turn_duration_seconds_check;
alter table public.word_chain_rooms
  add constraint word_chain_rooms_turn_duration_seconds_check
  check (turn_duration_seconds is null or turn_duration_seconds between 3 and 300);

alter table public.word_chain_rooms
  drop constraint if exists word_chain_rooms_chain_seed_word_check;
alter table public.word_chain_rooms
  add constraint word_chain_rooms_chain_seed_word_check
  check (char_length(chain_seed_word) between 1 and 40);

alter table public.word_chain_room_entries
  add column if not exists turn_number integer not null default 1,
  add column if not exists word_index_in_turn integer not null default 1;

alter table public.word_chain_room_entries
  drop constraint if exists word_chain_room_entries_room_id_slot_number_key;
alter table public.word_chain_room_entries
  drop constraint if exists word_chain_room_entries_turn_word_unique;
alter table public.word_chain_room_entries
  add constraint word_chain_room_entries_turn_word_unique
  unique (room_id, turn_number, word_index_in_turn);

-- Keep existing rooms and their history readable after the gameplay model changes.
update public.word_chain_rooms r
set current_turn_position = case
      when coalesce((select count(*) from public.word_chain_room_players p where p.room_id=r.id),0)=0 then 1
      else (r.current_slot % (select count(*)::integer from public.word_chain_room_players p where p.room_id=r.id))+1
    end,
    current_round = case
      when coalesce((select count(*) from public.word_chain_room_players p where p.room_id=r.id),0)=0 then 1
      else floor(r.current_slot::numeric/(select count(*) from public.word_chain_room_players p where p.room_id=r.id))::integer+1
    end,
    turn_started_at = case when r.status='running' then coalesce(r.turn_started_at,now()) else r.turn_started_at end,
    turn_deadline_at = case when r.status='running' then coalesce(r.turn_deadline_at,r.current_deadline_at) else r.turn_deadline_at end;

update public.word_chain_room_entries
set turn_number = slot_number,
    word_index_in_turn = 1;

drop function if exists public.create_word_chain_room(text,integer,integer,integer,boolean,text,integer);

create or replace function public.create_word_chain_room(
  p_title text,
  p_max_players integer,
  p_chain_seed_word text,
  p_turn_duration_seconds integer default 10,
  p_points_per_word integer default 10,
  p_require_unique_words boolean default true,
  p_rules text default ''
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
  if p_points_per_word not between 0 and 1000 then raise exception 'Kelime puanı 0–1000 arasında olmalı.'; end if;
  if char_length(coalesce(p_rules,''))>1000 then raise exception 'Kurallar en fazla 1000 karakter olabilir.'; end if;

  v_seed:=btrim(coalesce(p_chain_seed_word,''));
  if v_seed='' or char_length(v_seed)>40 or v_seed !~ '^[[:alpha:]]+
  loop
    v_code:=upper(substr(encode(gen_random_bytes(8),'hex'),1,6));
    exit when not exists(select 1 from public.word_chain_rooms where invite_code=v_code);
  end loop;

  insert into public.word_chain_rooms(
    invite_code,title,moderator_id,status,total_duration_seconds,words_per_player,
    points_per_word,require_unique_words,rules,max_players,chain_seed_word,turn_duration_seconds
  ) values (
    v_code,coalesce(nullif(btrim(p_title),''),'Canlı Kelime Zinciri'),auth.uid(),'waiting',
    1800,500,p_points_per_word,coalesce(p_require_unique_words,true),coalesce(p_rules,''),
    p_max_players,v_seed,p_turn_duration_seconds
  ) returning * into v_room;

  insert into public.word_chain_room_players(room_id,user_id,position)
  values(v_room.id,auth.uid(),1);

  return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code);
end;
$$;
revoke all on function public.create_word_chain_room(text,integer,text,integer,integer,boolean,text) from public,anon;
grant execute on function public.create_word_chain_room(text,integer,text,integer,integer,boolean,text) to authenticated;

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
  if not found or v_room.status<>'running' or v_room.turn_duration_seconds is null or v_room.turn_deadline_at is null then
    return;
  end if;

  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  if v_count<2 then
    update public.word_chain_rooms set status='finished',finished_at=now(),turn_deadline_at=null,current_deadline_at=null,updated_at=now()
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
    set current_turn_position=v_next_position,
        current_round=v_next_round,
        turn_started_at=v_deadline-make_interval(secs=>turn_duration_seconds),
        turn_deadline_at=v_deadline,
        current_deadline_at=v_deadline,
        updated_at=now()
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
  set status='running',started_at=now(),current_slot=0,current_turn_position=1,current_round=1,
      turn_started_at=now(),
      turn_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      current_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      turn_paused_remaining_ms=null,paused_remaining_ms=null,updated_at=now()
  where id=p_room_id;
end;
$$;
revoke all on function public.start_word_chain_room(uuid) from public,anon;
grant execute on function public.start_word_chain_room(uuid) to authenticated;

create or replace function public.submit_word_chain_room_word(p_room_id uuid,p_word text)
returns jsonb
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_player_id uuid;
  v_word text;
  v_normalized text;
  v_previous text;
  v_previous_normalized text;
  v_points integer;
  v_slot integer;
  v_turn_number integer;
  v_word_index integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun şu anda kelime kabul etmiyor.'; end if;

  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  select user_id into v_player_id from public.word_chain_room_players
  where room_id=p_room_id and position=v_room.current_turn_position;
  if v_player_id is distinct from auth.uid() then raise exception 'Şu an başka bir oyuncunun sırası.'; end if;
  if v_room.turn_deadline_at is not null and now()>=v_room.turn_deadline_at then
    raise exception 'Tur süren doldu; sıradaki oyuncuya geçildi.';
  end if;

  v_word:=btrim(coalesce(p_word,''));
  if v_word='' or char_length(v_word)>40 or v_word !~ '^[[:alpha:]]+$' then
    raise exception 'Yalnızca tek bir kelime yazabilirsin (1–40 harf).';
  end if;
  v_normalized:=private.normalize_word_chain_word(v_word);

  if not exists(
    select 1 from public.word_chain_dictionary_cache d
    where d.normalized_word=v_normalized and d.is_valid=true and d.expires_at>now()
  ) then
    raise exception 'Bu kelime TDK Güncel Türkçe Sözlükte doğrulanmadı. Sözlük bağlantısı yoksa tekrar deneyebilirsin.';
  end if;

  if v_room.require_unique_words and exists(
    select 1 from public.word_chain_room_entries e
    where e.room_id=p_room_id and private.normalize_word_chain_word(e.word)=v_normalized
  ) then raise exception 'Bu kelime daha önce kullanıldı; başka bir kelime seç.'; end if;

  select word into v_previous from public.word_chain_room_entries
  where room_id=p_room_id and word is not null order by slot_number desc limit 1;
  v_previous:=coalesce(v_previous,v_room.chain_seed_word);
  v_previous_normalized:=regexp_replace(private.normalize_word_chain_word(v_previous),'[^[:alpha:]]','','g');
  if left(v_normalized,1)<>right(v_previous_normalized,1) then
    raise exception 'Kelimenin ilk harfi zincirin son harfi olan "'||right(v_previous_normalized,1)||'" olmalı.';
  end if;

  v_slot:=v_room.current_slot+1;
  v_turn_number:=(v_room.current_round-1)*v_count+v_room.current_turn_position;
  select count(*)::integer+1 into v_word_index
  from public.word_chain_room_entries
  where room_id=p_room_id and turn_number=v_turn_number;

  v_points:=v_room.points_per_word;
  insert into public.word_chain_room_entries(room_id,slot_number,player_id,player_word_number,word,points,submitted_at,turn_number,word_index_in_turn)
  values(p_room_id,v_slot,auth.uid(),v_word_index,v_word,v_points,now(),v_turn_number,v_word_index);

  update public.word_chain_room_players set score=score+v_points
  where room_id=p_room_id and user_id=auth.uid();
  update public.word_chain_rooms set current_slot=v_slot,updated_at=now() where id=p_room_id;

  return jsonb_build_object('accepted',true,'points',v_points,'slot',v_slot,'word_index_in_turn',v_word_index);
end;
$$;
revoke all on function public.submit_word_chain_room_word(uuid,text) from public,anon;
grant execute on function public.submit_word_chain_room_word(uuid,text) to authenticated;

create or replace function public.finish_word_chain_room_turn(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path=public,private
as $$
declare v_room public.word_chain_rooms%rowtype; v_count integer; v_next integer; v_round integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun devam etmiyor.'; end if;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  if not exists(select 1 from public.word_chain_room_players where room_id=p_room_id and position=v_room.current_turn_position and user_id=auth.uid())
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
$$;
revoke all on function public.finish_word_chain_room_turn(uuid) from public,anon;
grant execute on function public.finish_word_chain_room_turn(uuid) to authenticated;

create or replace function public.get_word_chain_room_status(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_active uuid;
  v_name text;
  v_remaining bigint;
  v_last_word text;
begin
  if auth.uid() is null or not exists(
    select 1 from public.word_chain_room_players where room_id=p_room_id and user_id=auth.uid()
  ) then raise exception 'Bu oyun odasına erişimin yok.'; end if;

  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  select user_id into v_active from public.word_chain_room_players
  where room_id=p_room_id and position=v_room.current_turn_position;
  select display_name into v_name from public.profiles where id=v_active;
  select word into v_last_word from public.word_chain_room_entries
  where room_id=p_room_id and word is not null order by slot_number desc limit 1;
  v_last_word:=coalesce(v_last_word,v_room.chain_seed_word);

  if v_room.status='running' and v_room.turn_deadline_at is not null then
    v_remaining:=greatest(0,floor(extract(epoch from (v_room.turn_deadline_at-now()))*1000));
  else
    v_remaining:=null;
  end if;

  return jsonb_build_object(
    'room',to_jsonb(v_room),
    'players',(select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'display_name',coalesce(pr.display_name,'Oyuncu'),'position',p.position,'score',p.score) order by p.position),'[]'::jsonb)
      from public.word_chain_room_players p join public.profiles pr on pr.id=p.user_id where p.room_id=p_room_id),
    'entries',(select coalesce(jsonb_agg(jsonb_build_object('slot_number',e.slot_number,'player_id',e.player_id,'display_name',coalesce(pr.display_name,'Oyuncu'),'player_word_number',e.player_word_number,'word',e.word,'points',e.points,'submitted_at',e.submitted_at,'turn_number',e.turn_number,'word_index_in_turn',e.word_index_in_turn) order by e.slot_number),'[]'::jsonb)
      from public.word_chain_room_entries e join public.profiles pr on pr.id=e.player_id where e.room_id=p_room_id),
    'active_player_id',v_active,'active_player_name',v_name,
    'remaining_ms',v_remaining,'total_slots',null,'slot_duration_ms',null,
    'current_round',v_room.current_round,'current_turn_position',v_room.current_turn_position,
    'chain_current_word',v_last_word,'chain_next_letter',right(regexp_replace(private.normalize_word_chain_word(v_last_word),'[^[:alpha:]]','','g'),1)
  );
end;
$$;
revoke all on function public.get_word_chain_room_status(uuid) from public,anon;
grant execute on function public.get_word_chain_room_status(uuid) to authenticated;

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

  update public.word_chain_rooms
  set turn_paused_remaining_ms=case when turn_deadline_at is null then null else greatest(0,floor(extract(epoch from (turn_deadline_at-now()))*1000)::integer) end,
      paused_remaining_ms=case when turn_deadline_at is null then null else greatest(0,floor(extract(epoch from (turn_deadline_at-now()))*1000)::integer) end,
      status='paused',turn_deadline_at=null,current_deadline_at=null,updated_at=now()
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
      turn_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>coalesce(turn_paused_remaining_ms,turn_duration_seconds*1000)/1000.0) end,
      current_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>coalesce(turn_paused_remaining_ms,turn_duration_seconds*1000)/1000.0) end,
      turn_paused_remaining_ms=null,paused_remaining_ms=null,updated_at=now()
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
  set status='finished',finished_at=now(),turn_deadline_at=null,current_deadline_at=null,updated_at=now()
  where id=p_room_id and moderator_id=auth.uid() and status in ('waiting','running','paused');
  if not found then raise exception 'Oyunu bitirme yetkin yok veya oyun zaten sona ermiş.'; end if;
end;
$$;
revoke all on function public.end_word_chain_room(uuid) from public,anon;
grant execute on function public.end_word_chain_room(uuid) to authenticated;
 then
    raise exception 'Başlangıç kelimesi yalnızca harflerden oluşan, 1–40 karakterlik tek kelime olmalı.';
  end if;
  if not exists(
    select 1 from public.word_chain_dictionary_cache d
    where d.normalized_word=private.normalize_word_chain_word(v_seed)
      and d.is_valid=true and d.expires_at>now()
  ) then
    raise exception 'Başlangıç kelimesi TDK Güncel Türkçe Sözlükte doğrulanmalı.';
  end if;

  loop
    v_code:=upper(substr(encode(gen_random_bytes(8),'hex'),1,6));
    exit when not exists(select 1 from public.word_chain_rooms where invite_code=v_code);
  end loop;

  insert into public.word_chain_rooms(
    invite_code,title,moderator_id,status,total_duration_seconds,words_per_player,
    points_per_word,require_unique_words,rules,max_players,chain_seed_word,turn_duration_seconds
  ) values (
    v_code,coalesce(nullif(btrim(p_title),''),'Canlı Kelime Zinciri'),auth.uid(),'waiting',
    1800,500,p_points_per_word,coalesce(p_require_unique_words,true),coalesce(p_rules,''),
    p_max_players,v_seed,p_turn_duration_seconds
  ) returning * into v_room;

  insert into public.word_chain_room_players(room_id,user_id,position)
  values(v_room.id,auth.uid(),1);

  return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code);
end;
$$;
revoke all on function public.create_word_chain_room(text,integer,text,integer,integer,boolean,text) from public,anon;
grant execute on function public.create_word_chain_room(text,integer,text,integer,integer,boolean,text) to authenticated;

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
  if not found or v_room.status<>'running' or v_room.turn_duration_seconds is null or v_room.turn_deadline_at is null then
    return;
  end if;

  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  if v_count<2 then
    update public.word_chain_rooms set status='finished',finished_at=now(),turn_deadline_at=null,current_deadline_at=null,updated_at=now()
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
    set current_turn_position=v_next_position,
        current_round=v_next_round,
        turn_started_at=v_deadline-make_interval(secs=>turn_duration_seconds),
        turn_deadline_at=v_deadline,
        current_deadline_at=v_deadline,
        updated_at=now()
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
  set status='running',started_at=now(),current_slot=0,current_turn_position=1,current_round=1,
      turn_started_at=now(),
      turn_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      current_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      turn_paused_remaining_ms=null,paused_remaining_ms=null,updated_at=now()
  where id=p_room_id;
end;
$$;
revoke all on function public.start_word_chain_room(uuid) from public,anon;
grant execute on function public.start_word_chain_room(uuid) to authenticated;

create or replace function public.submit_word_chain_room_word(p_room_id uuid,p_word text)
returns jsonb
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_player_id uuid;
  v_word text;
  v_normalized text;
  v_previous text;
  v_previous_normalized text;
  v_points integer;
  v_slot integer;
  v_turn_number integer;
  v_word_index integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun şu anda kelime kabul etmiyor.'; end if;

  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  select user_id into v_player_id from public.word_chain_room_players
  where room_id=p_room_id and position=v_room.current_turn_position;
  if v_player_id is distinct from auth.uid() then raise exception 'Şu an başka bir oyuncunun sırası.'; end if;
  if v_room.turn_deadline_at is not null and now()>=v_room.turn_deadline_at then
    raise exception 'Tur süren doldu; sıradaki oyuncuya geçildi.';
  end if;

  v_word:=btrim(coalesce(p_word,''));
  if v_word='' or char_length(v_word)>40 or v_word !~ '^[[:alpha:]]+$' then
    raise exception 'Yalnızca tek bir kelime yazabilirsin (1–40 harf).';
  end if;
  v_normalized:=private.normalize_word_chain_word(v_word);

  if not exists(
    select 1 from public.word_chain_dictionary_cache d
    where d.normalized_word=v_normalized and d.is_valid=true and d.expires_at>now()
  ) then
    raise exception 'Bu kelime TDK Güncel Türkçe Sözlükte doğrulanmadı. Sözlük bağlantısı yoksa tekrar deneyebilirsin.';
  end if;

  if v_room.require_unique_words and exists(
    select 1 from public.word_chain_room_entries e
    where e.room_id=p_room_id and private.normalize_word_chain_word(e.word)=v_normalized
  ) then raise exception 'Bu kelime daha önce kullanıldı; başka bir kelime seç.'; end if;

  select word into v_previous from public.word_chain_room_entries
  where room_id=p_room_id and word is not null order by slot_number desc limit 1;
  v_previous:=coalesce(v_previous,v_room.chain_seed_word);
  v_previous_normalized:=regexp_replace(private.normalize_word_chain_word(v_previous),'[^[:alpha:]]','','g');
  if left(v_normalized,1)<>right(v_previous_normalized,1) then
    raise exception 'Kelimenin ilk harfi zincirin son harfi olan "'||right(v_previous_normalized,1)||'" olmalı.';
  end if;

  v_slot:=v_room.current_slot+1;
  v_turn_number:=(v_room.current_round-1)*v_count+v_room.current_turn_position;
  select count(*)::integer+1 into v_word_index
  from public.word_chain_room_entries
  where room_id=p_room_id and turn_number=v_turn_number;

  v_points:=v_room.points_per_word;
  insert into public.word_chain_room_entries(room_id,slot_number,player_id,player_word_number,word,points,submitted_at,turn_number,word_index_in_turn)
  values(p_room_id,v_slot,auth.uid(),v_word_index,v_word,v_points,now(),v_turn_number,v_word_index);

  update public.word_chain_room_players set score=score+v_points
  where room_id=p_room_id and user_id=auth.uid();
  update public.word_chain_rooms set current_slot=v_slot,updated_at=now() where id=p_room_id;

  return jsonb_build_object('accepted',true,'points',v_points,'slot',v_slot,'word_index_in_turn',v_word_index);
end;
$$;
revoke all on function public.submit_word_chain_room_word(uuid,text) from public,anon;
grant execute on function public.submit_word_chain_room_word(uuid,text) to authenticated;

create or replace function public.finish_word_chain_room_turn(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path=public,private
as $$
declare v_room public.word_chain_rooms%rowtype; v_count integer; v_next integer; v_round integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun devam etmiyor.'; end if;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  if not exists(select 1 from public.word_chain_room_players where room_id=p_room_id and position=v_room.current_turn_position and user_id=auth.uid())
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
$$;
revoke all on function public.finish_word_chain_room_turn(uuid) from public,anon;
grant execute on function public.finish_word_chain_room_turn(uuid) to authenticated;

create or replace function public.get_word_chain_room_status(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_active uuid;
  v_name text;
  v_remaining bigint;
  v_last_word text;
begin
  if auth.uid() is null or not exists(
    select 1 from public.word_chain_room_players where room_id=p_room_id and user_id=auth.uid()
  ) then raise exception 'Bu oyun odasına erişimin yok.'; end if;

  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  select user_id into v_active from public.word_chain_room_players
  where room_id=p_room_id and position=v_room.current_turn_position;
  select display_name into v_name from public.profiles where id=v_active;
  select word into v_last_word from public.word_chain_room_entries
  where room_id=p_room_id and word is not null order by slot_number desc limit 1;
  v_last_word:=coalesce(v_last_word,v_room.chain_seed_word);

  if v_room.status='running' and v_room.turn_deadline_at is not null then
    v_remaining:=greatest(0,floor(extract(epoch from (v_room.turn_deadline_at-now()))*1000));
  else
    v_remaining:=null;
  end if;

  return jsonb_build_object(
    'room',to_jsonb(v_room),
    'players',(select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'display_name',coalesce(pr.display_name,'Oyuncu'),'position',p.position,'score',p.score) order by p.position),'[]'::jsonb)
      from public.word_chain_room_players p join public.profiles pr on pr.id=p.user_id where p.room_id=p_room_id),
    'entries',(select coalesce(jsonb_agg(jsonb_build_object('slot_number',e.slot_number,'player_id',e.player_id,'display_name',coalesce(pr.display_name,'Oyuncu'),'player_word_number',e.player_word_number,'word',e.word,'points',e.points,'submitted_at',e.submitted_at,'turn_number',e.turn_number,'word_index_in_turn',e.word_index_in_turn) order by e.slot_number),'[]'::jsonb)
      from public.word_chain_room_entries e join public.profiles pr on pr.id=e.player_id where e.room_id=p_room_id),
    'active_player_id',v_active,'active_player_name',v_name,
    'remaining_ms',v_remaining,'total_slots',null,'slot_duration_ms',null,
    'current_round',v_room.current_round,'current_turn_position',v_room.current_turn_position,
    'chain_current_word',v_last_word,'chain_next_letter',right(regexp_replace(private.normalize_word_chain_word(v_last_word),'[^[:alpha:]]','','g'),1)
  );
end;
$$;
revoke all on function public.get_word_chain_room_status(uuid) from public,anon;
grant execute on function public.get_word_chain_room_status(uuid) to authenticated;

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

  update public.word_chain_rooms
  set turn_paused_remaining_ms=case when turn_deadline_at is null then null else greatest(0,floor(extract(epoch from (turn_deadline_at-now()))*1000)::integer) end,
      paused_remaining_ms=case when turn_deadline_at is null then null else greatest(0,floor(extract(epoch from (turn_deadline_at-now()))*1000)::integer) end,
      status='paused',turn_deadline_at=null,current_deadline_at=null,updated_at=now()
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
      turn_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>coalesce(turn_paused_remaining_ms,turn_duration_seconds*1000)/1000.0) end,
      current_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>coalesce(turn_paused_remaining_ms,turn_duration_seconds*1000)/1000.0) end,
      turn_paused_remaining_ms=null,paused_remaining_ms=null,updated_at=now()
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
  set status='finished',finished_at=now(),turn_deadline_at=null,current_deadline_at=null,updated_at=now()
  where id=p_room_id and moderator_id=auth.uid() and status in ('waiting','running','paused');
  if not found then raise exception 'Oyunu bitirme yetkin yok veya oyun zaten sona ermiş.'; end if;
end;
$$;
revoke all on function public.end_word_chain_room(uuid) from public,anon;
grant execute on function public.end_word_chain_room(uuid) to authenticated;
 then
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
    v_code:=upper(substr(encode(gen_random_bytes(8),'hex'),1,6));
    exit when not exists(select 1 from public.word_chain_rooms where invite_code=v_code);
  end loop;

  insert into public.word_chain_rooms(
    invite_code,title,moderator_id,status,total_duration_seconds,words_per_player,
    points_per_word,require_unique_words,rules,max_players,chain_seed_word,turn_duration_seconds
  ) values (
    v_code,coalesce(nullif(btrim(p_title),''),'Canlı Kelime Zinciri'),auth.uid(),'waiting',
    1800,500,p_points_per_word,coalesce(p_require_unique_words,true),coalesce(p_rules,''),
    p_max_players,v_seed,p_turn_duration_seconds
  ) returning * into v_room;

  insert into public.word_chain_room_players(room_id,user_id,position)
  values(v_room.id,auth.uid(),1);

  return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code);
end;
$$;
revoke all on function public.create_word_chain_room(text,integer,text,integer,integer,boolean,text) from public,anon;
grant execute on function public.create_word_chain_room(text,integer,text,integer,integer,boolean,text) to authenticated;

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
  if not found or v_room.status<>'running' or v_room.turn_duration_seconds is null or v_room.turn_deadline_at is null then
    return;
  end if;

  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  if v_count<2 then
    update public.word_chain_rooms set status='finished',finished_at=now(),turn_deadline_at=null,current_deadline_at=null,updated_at=now()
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
    set current_turn_position=v_next_position,
        current_round=v_next_round,
        turn_started_at=v_deadline-make_interval(secs=>turn_duration_seconds),
        turn_deadline_at=v_deadline,
        current_deadline_at=v_deadline,
        updated_at=now()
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
  set status='running',started_at=now(),current_slot=0,current_turn_position=1,current_round=1,
      turn_started_at=now(),
      turn_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      current_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      turn_paused_remaining_ms=null,paused_remaining_ms=null,updated_at=now()
  where id=p_room_id;
end;
$$;
revoke all on function public.start_word_chain_room(uuid) from public,anon;
grant execute on function public.start_word_chain_room(uuid) to authenticated;

create or replace function public.submit_word_chain_room_word(p_room_id uuid,p_word text)
returns jsonb
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_player_id uuid;
  v_word text;
  v_normalized text;
  v_previous text;
  v_previous_normalized text;
  v_points integer;
  v_slot integer;
  v_turn_number integer;
  v_word_index integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun şu anda kelime kabul etmiyor.'; end if;

  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  select user_id into v_player_id from public.word_chain_room_players
  where room_id=p_room_id and position=v_room.current_turn_position;
  if v_player_id is distinct from auth.uid() then raise exception 'Şu an başka bir oyuncunun sırası.'; end if;
  if v_room.turn_deadline_at is not null and now()>=v_room.turn_deadline_at then
    raise exception 'Tur süren doldu; sıradaki oyuncuya geçildi.';
  end if;

  v_word:=btrim(coalesce(p_word,''));
  if v_word='' or char_length(v_word)>40 or v_word !~ '^[[:alpha:]]+$' then
    raise exception 'Yalnızca tek bir kelime yazabilirsin (1–40 harf).';
  end if;
  v_normalized:=private.normalize_word_chain_word(v_word);

  if not exists(
    select 1 from public.word_chain_dictionary_cache d
    where d.normalized_word=v_normalized and d.is_valid=true and d.expires_at>now()
  ) then
    raise exception 'Bu kelime TDK Güncel Türkçe Sözlükte doğrulanmadı. Sözlük bağlantısı yoksa tekrar deneyebilirsin.';
  end if;

  if v_room.require_unique_words and exists(
    select 1 from public.word_chain_room_entries e
    where e.room_id=p_room_id and private.normalize_word_chain_word(e.word)=v_normalized
  ) then raise exception 'Bu kelime daha önce kullanıldı; başka bir kelime seç.'; end if;

  select word into v_previous from public.word_chain_room_entries
  where room_id=p_room_id and word is not null order by slot_number desc limit 1;
  v_previous:=coalesce(v_previous,v_room.chain_seed_word);
  v_previous_normalized:=regexp_replace(private.normalize_word_chain_word(v_previous),'[^[:alpha:]]','','g');
  if left(v_normalized,1)<>right(v_previous_normalized,1) then
    raise exception 'Kelimenin ilk harfi zincirin son harfi olan "'||right(v_previous_normalized,1)||'" olmalı.';
  end if;

  v_slot:=v_room.current_slot+1;
  v_turn_number:=(v_room.current_round-1)*v_count+v_room.current_turn_position;
  select count(*)::integer+1 into v_word_index
  from public.word_chain_room_entries
  where room_id=p_room_id and turn_number=v_turn_number;

  v_points:=v_room.points_per_word;
  insert into public.word_chain_room_entries(room_id,slot_number,player_id,player_word_number,word,points,submitted_at,turn_number,word_index_in_turn)
  values(p_room_id,v_slot,auth.uid(),v_word_index,v_word,v_points,now(),v_turn_number,v_word_index);

  update public.word_chain_room_players set score=score+v_points
  where room_id=p_room_id and user_id=auth.uid();
  update public.word_chain_rooms set current_slot=v_slot,updated_at=now() where id=p_room_id;

  return jsonb_build_object('accepted',true,'points',v_points,'slot',v_slot,'word_index_in_turn',v_word_index);
end;
$$;
revoke all on function public.submit_word_chain_room_word(uuid,text) from public,anon;
grant execute on function public.submit_word_chain_room_word(uuid,text) to authenticated;

create or replace function public.finish_word_chain_room_turn(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path=public,private
as $$
declare v_room public.word_chain_rooms%rowtype; v_count integer; v_next integer; v_round integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun devam etmiyor.'; end if;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  if not exists(select 1 from public.word_chain_room_players where room_id=p_room_id and position=v_room.current_turn_position and user_id=auth.uid())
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
$$;
revoke all on function public.finish_word_chain_room_turn(uuid) from public,anon;
grant execute on function public.finish_word_chain_room_turn(uuid) to authenticated;

create or replace function public.get_word_chain_room_status(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_active uuid;
  v_name text;
  v_remaining bigint;
  v_last_word text;
begin
  if auth.uid() is null or not exists(
    select 1 from public.word_chain_room_players where room_id=p_room_id and user_id=auth.uid()
  ) then raise exception 'Bu oyun odasına erişimin yok.'; end if;

  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  select user_id into v_active from public.word_chain_room_players
  where room_id=p_room_id and position=v_room.current_turn_position;
  select display_name into v_name from public.profiles where id=v_active;
  select word into v_last_word from public.word_chain_room_entries
  where room_id=p_room_id and word is not null order by slot_number desc limit 1;
  v_last_word:=coalesce(v_last_word,v_room.chain_seed_word);

  if v_room.status='running' and v_room.turn_deadline_at is not null then
    v_remaining:=greatest(0,floor(extract(epoch from (v_room.turn_deadline_at-now()))*1000));
  else
    v_remaining:=null;
  end if;

  return jsonb_build_object(
    'room',to_jsonb(v_room),
    'players',(select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'display_name',coalesce(pr.display_name,'Oyuncu'),'position',p.position,'score',p.score) order by p.position),'[]'::jsonb)
      from public.word_chain_room_players p join public.profiles pr on pr.id=p.user_id where p.room_id=p_room_id),
    'entries',(select coalesce(jsonb_agg(jsonb_build_object('slot_number',e.slot_number,'player_id',e.player_id,'display_name',coalesce(pr.display_name,'Oyuncu'),'player_word_number',e.player_word_number,'word',e.word,'points',e.points,'submitted_at',e.submitted_at,'turn_number',e.turn_number,'word_index_in_turn',e.word_index_in_turn) order by e.slot_number),'[]'::jsonb)
      from public.word_chain_room_entries e join public.profiles pr on pr.id=e.player_id where e.room_id=p_room_id),
    'active_player_id',v_active,'active_player_name',v_name,
    'remaining_ms',v_remaining,'total_slots',null,'slot_duration_ms',null,
    'current_round',v_room.current_round,'current_turn_position',v_room.current_turn_position,
    'chain_current_word',v_last_word,'chain_next_letter',right(regexp_replace(private.normalize_word_chain_word(v_last_word),'[^[:alpha:]]','','g'),1)
  );
end;
$$;
revoke all on function public.get_word_chain_room_status(uuid) from public,anon;
grant execute on function public.get_word_chain_room_status(uuid) to authenticated;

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

  update public.word_chain_rooms
  set turn_paused_remaining_ms=case when turn_deadline_at is null then null else greatest(0,floor(extract(epoch from (turn_deadline_at-now()))*1000)::integer) end,
      paused_remaining_ms=case when turn_deadline_at is null then null else greatest(0,floor(extract(epoch from (turn_deadline_at-now()))*1000)::integer) end,
      status='paused',turn_deadline_at=null,current_deadline_at=null,updated_at=now()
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
      turn_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>coalesce(turn_paused_remaining_ms,turn_duration_seconds*1000)/1000.0) end,
      current_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>coalesce(turn_paused_remaining_ms,turn_duration_seconds*1000)/1000.0) end,
      turn_paused_remaining_ms=null,paused_remaining_ms=null,updated_at=now()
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
  set status='finished',finished_at=now(),turn_deadline_at=null,current_deadline_at=null,updated_at=now()
  where id=p_room_id and moderator_id=auth.uid() and status in ('waiting','running','paused');
  if not found then raise exception 'Oyunu bitirme yetkin yok veya oyun zaten sona ermiş.'; end if;
end;
$$;
revoke all on function public.end_word_chain_room(uuid) from public,anon;
grant execute on function public.end_word_chain_room(uuid) to authenticated;
 then
    raise exception 'Başlangıç kelimesi yalnızca harflerden oluşan, 1–40 karakterlik tek kelime olmalı.';
  end if;
  if not exists(
    select 1 from public.word_chain_dictionary_cache d
    where d.normalized_word=private.normalize_word_chain_word(v_seed)
      and d.is_valid=true and d.expires_at>now()
  ) then
    raise exception 'Başlangıç kelimesi TDK Güncel Türkçe Sözlükte doğrulanmalı.';
  end if;

  loop
    v_code:=upper(substr(encode(gen_random_bytes(8),'hex'),1,6));
    exit when not exists(select 1 from public.word_chain_rooms where invite_code=v_code);
  end loop;

  insert into public.word_chain_rooms(
    invite_code,title,moderator_id,status,total_duration_seconds,words_per_player,
    points_per_word,require_unique_words,rules,max_players,chain_seed_word,turn_duration_seconds
  ) values (
    v_code,coalesce(nullif(btrim(p_title),''),'Canlı Kelime Zinciri'),auth.uid(),'waiting',
    1800,500,p_points_per_word,coalesce(p_require_unique_words,true),coalesce(p_rules,''),
    p_max_players,v_seed,p_turn_duration_seconds
  ) returning * into v_room;

  insert into public.word_chain_room_players(room_id,user_id,position)
  values(v_room.id,auth.uid(),1);

  return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code);
end;
$$;
revoke all on function public.create_word_chain_room(text,integer,text,integer,integer,boolean,text) from public,anon;
grant execute on function public.create_word_chain_room(text,integer,text,integer,integer,boolean,text) to authenticated;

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
  if not found or v_room.status<>'running' or v_room.turn_duration_seconds is null or v_room.turn_deadline_at is null then
    return;
  end if;

  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  if v_count<2 then
    update public.word_chain_rooms set status='finished',finished_at=now(),turn_deadline_at=null,current_deadline_at=null,updated_at=now()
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
    set current_turn_position=v_next_position,
        current_round=v_next_round,
        turn_started_at=v_deadline-make_interval(secs=>turn_duration_seconds),
        turn_deadline_at=v_deadline,
        current_deadline_at=v_deadline,
        updated_at=now()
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
  set status='running',started_at=now(),current_slot=0,current_turn_position=1,current_round=1,
      turn_started_at=now(),
      turn_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      current_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>turn_duration_seconds) end,
      turn_paused_remaining_ms=null,paused_remaining_ms=null,updated_at=now()
  where id=p_room_id;
end;
$$;
revoke all on function public.start_word_chain_room(uuid) from public,anon;
grant execute on function public.start_word_chain_room(uuid) to authenticated;

create or replace function public.submit_word_chain_room_word(p_room_id uuid,p_word text)
returns jsonb
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_player_id uuid;
  v_word text;
  v_normalized text;
  v_previous text;
  v_previous_normalized text;
  v_points integer;
  v_slot integer;
  v_turn_number integer;
  v_word_index integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun şu anda kelime kabul etmiyor.'; end if;

  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  select user_id into v_player_id from public.word_chain_room_players
  where room_id=p_room_id and position=v_room.current_turn_position;
  if v_player_id is distinct from auth.uid() then raise exception 'Şu an başka bir oyuncunun sırası.'; end if;
  if v_room.turn_deadline_at is not null and now()>=v_room.turn_deadline_at then
    raise exception 'Tur süren doldu; sıradaki oyuncuya geçildi.';
  end if;

  v_word:=btrim(coalesce(p_word,''));
  if v_word='' or char_length(v_word)>40 or v_word !~ '^[[:alpha:]]+$' then
    raise exception 'Yalnızca tek bir kelime yazabilirsin (1–40 harf).';
  end if;
  v_normalized:=private.normalize_word_chain_word(v_word);

  if not exists(
    select 1 from public.word_chain_dictionary_cache d
    where d.normalized_word=v_normalized and d.is_valid=true and d.expires_at>now()
  ) then
    raise exception 'Bu kelime TDK Güncel Türkçe Sözlükte doğrulanmadı. Sözlük bağlantısı yoksa tekrar deneyebilirsin.';
  end if;

  if v_room.require_unique_words and exists(
    select 1 from public.word_chain_room_entries e
    where e.room_id=p_room_id and private.normalize_word_chain_word(e.word)=v_normalized
  ) then raise exception 'Bu kelime daha önce kullanıldı; başka bir kelime seç.'; end if;

  select word into v_previous from public.word_chain_room_entries
  where room_id=p_room_id and word is not null order by slot_number desc limit 1;
  v_previous:=coalesce(v_previous,v_room.chain_seed_word);
  v_previous_normalized:=regexp_replace(private.normalize_word_chain_word(v_previous),'[^[:alpha:]]','','g');
  if left(v_normalized,1)<>right(v_previous_normalized,1) then
    raise exception 'Kelimenin ilk harfi zincirin son harfi olan "'||right(v_previous_normalized,1)||'" olmalı.';
  end if;

  v_slot:=v_room.current_slot+1;
  v_turn_number:=(v_room.current_round-1)*v_count+v_room.current_turn_position;
  select count(*)::integer+1 into v_word_index
  from public.word_chain_room_entries
  where room_id=p_room_id and turn_number=v_turn_number;

  v_points:=v_room.points_per_word;
  insert into public.word_chain_room_entries(room_id,slot_number,player_id,player_word_number,word,points,submitted_at,turn_number,word_index_in_turn)
  values(p_room_id,v_slot,auth.uid(),v_word_index,v_word,v_points,now(),v_turn_number,v_word_index);

  update public.word_chain_room_players set score=score+v_points
  where room_id=p_room_id and user_id=auth.uid();
  update public.word_chain_rooms set current_slot=v_slot,updated_at=now() where id=p_room_id;

  return jsonb_build_object('accepted',true,'points',v_points,'slot',v_slot,'word_index_in_turn',v_word_index);
end;
$$;
revoke all on function public.submit_word_chain_room_word(uuid,text) from public,anon;
grant execute on function public.submit_word_chain_room_word(uuid,text) to authenticated;

create or replace function public.finish_word_chain_room_turn(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path=public,private
as $$
declare v_room public.word_chain_rooms%rowtype; v_count integer; v_next integer; v_round integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun devam etmiyor.'; end if;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  if not exists(select 1 from public.word_chain_room_players where room_id=p_room_id and position=v_room.current_turn_position and user_id=auth.uid())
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
$$;
revoke all on function public.finish_word_chain_room_turn(uuid) from public,anon;
grant execute on function public.finish_word_chain_room_turn(uuid) to authenticated;

create or replace function public.get_word_chain_room_status(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_active uuid;
  v_name text;
  v_remaining bigint;
  v_last_word text;
begin
  if auth.uid() is null or not exists(
    select 1 from public.word_chain_room_players where room_id=p_room_id and user_id=auth.uid()
  ) then raise exception 'Bu oyun odasına erişimin yok.'; end if;

  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  select user_id into v_active from public.word_chain_room_players
  where room_id=p_room_id and position=v_room.current_turn_position;
  select display_name into v_name from public.profiles where id=v_active;
  select word into v_last_word from public.word_chain_room_entries
  where room_id=p_room_id and word is not null order by slot_number desc limit 1;
  v_last_word:=coalesce(v_last_word,v_room.chain_seed_word);

  if v_room.status='running' and v_room.turn_deadline_at is not null then
    v_remaining:=greatest(0,floor(extract(epoch from (v_room.turn_deadline_at-now()))*1000));
  else
    v_remaining:=null;
  end if;

  return jsonb_build_object(
    'room',to_jsonb(v_room),
    'players',(select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'display_name',coalesce(pr.display_name,'Oyuncu'),'position',p.position,'score',p.score) order by p.position),'[]'::jsonb)
      from public.word_chain_room_players p join public.profiles pr on pr.id=p.user_id where p.room_id=p_room_id),
    'entries',(select coalesce(jsonb_agg(jsonb_build_object('slot_number',e.slot_number,'player_id',e.player_id,'display_name',coalesce(pr.display_name,'Oyuncu'),'player_word_number',e.player_word_number,'word',e.word,'points',e.points,'submitted_at',e.submitted_at,'turn_number',e.turn_number,'word_index_in_turn',e.word_index_in_turn) order by e.slot_number),'[]'::jsonb)
      from public.word_chain_room_entries e join public.profiles pr on pr.id=e.player_id where e.room_id=p_room_id),
    'active_player_id',v_active,'active_player_name',v_name,
    'remaining_ms',v_remaining,'total_slots',null,'slot_duration_ms',null,
    'current_round',v_room.current_round,'current_turn_position',v_room.current_turn_position,
    'chain_current_word',v_last_word,'chain_next_letter',right(regexp_replace(private.normalize_word_chain_word(v_last_word),'[^[:alpha:]]','','g'),1)
  );
end;
$$;
revoke all on function public.get_word_chain_room_status(uuid) from public,anon;
grant execute on function public.get_word_chain_room_status(uuid) to authenticated;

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

  update public.word_chain_rooms
  set turn_paused_remaining_ms=case when turn_deadline_at is null then null else greatest(0,floor(extract(epoch from (turn_deadline_at-now()))*1000)::integer) end,
      paused_remaining_ms=case when turn_deadline_at is null then null else greatest(0,floor(extract(epoch from (turn_deadline_at-now()))*1000)::integer) end,
      status='paused',turn_deadline_at=null,current_deadline_at=null,updated_at=now()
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
      turn_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>coalesce(turn_paused_remaining_ms,turn_duration_seconds*1000)/1000.0) end,
      current_deadline_at=case when turn_duration_seconds is null then null else now()+make_interval(secs=>coalesce(turn_paused_remaining_ms,turn_duration_seconds*1000)/1000.0) end,
      turn_paused_remaining_ms=null,paused_remaining_ms=null,updated_at=now()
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
  set status='finished',finished_at=now(),turn_deadline_at=null,current_deadline_at=null,updated_at=now()
  where id=p_room_id and moderator_id=auth.uid() and status in ('waiting','running','paused');
  if not found then raise exception 'Oyunu bitirme yetkin yok veya oyun zaten sona ermiş.'; end if;
end;
$$;
revoke all on function public.end_word_chain_room(uuid) from public,anon;
grant execute on function public.end_word_chain_room(uuid) to authenticated;
