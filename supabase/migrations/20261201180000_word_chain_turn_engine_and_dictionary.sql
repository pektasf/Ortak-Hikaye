-- Turn-based multi-word word-chain engine with server-side dictionary validation.
-- Existing room/player/entry data is retained. Legacy duration columns remain for compatibility.

alter table public.word_chain_rooms
  add column if not exists turn_duration_seconds integer,
  add column if not exists max_rounds integer,
  add column if not exists turn_mode text not null default 'legacy'
    check (turn_mode in ('legacy','timed','untimed'));

alter table public.word_chain_rooms
  drop constraint if exists word_chain_rooms_turn_duration_seconds_check,
  add constraint word_chain_rooms_turn_duration_seconds_check
    check (turn_duration_seconds is null or turn_duration_seconds between 3 and 300),
  drop constraint if exists word_chain_rooms_max_rounds_check,
  add constraint word_chain_rooms_max_rounds_check
    check (max_rounds is null or max_rounds between 1 and 1000);

-- A private-to-clients cache. Only the Edge Function service role may write/read it.
create table if not exists public.word_chain_dictionary_cache (
  normalized_word text primary key,
  is_valid boolean not null,
  provider text not null default 'TDK Güncel Türkçe Sözlük',
  checked_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table public.word_chain_dictionary_cache enable row level security;
revoke all on public.word_chain_dictionary_cache from anon, authenticated;
grant all on public.word_chain_dictionary_cache to service_role;

-- New rooms use timed turns or unlimited turns. Each player can submit any
-- number of words during their turn. max_rounds NULL means moderator-ended.
drop function if exists public.create_word_chain_room(text,integer,integer,integer,boolean,text,integer);
create or replace function public.create_word_chain_room(
  p_title text,
  p_total_duration_seconds integer,
  p_words_per_player integer,
  p_points_per_word integer default 10,
  p_require_unique_words boolean default true,
  p_rules text default '',
  p_max_players integer default 4,
  p_turn_duration_seconds integer default 10,
  p_max_rounds integer default null
) returns jsonb
language plpgsql security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_code text;
begin
  if auth.uid() is null then raise exception 'Oda oluşturmak için giriş yapmalısın.'; end if;
  if p_max_players not between 2 and 600 then raise exception 'Oyuncu sayısı 2–600 arasında olmalı.'; end if;
  if p_turn_duration_seconds is not null and p_turn_duration_seconds not between 3 and 300 then
    raise exception 'Tur süresi 3–300 saniye arasında olmalı veya süresiz seçilmeli.';
  end if;
  if p_max_rounds is not null and p_max_rounds not between 1 and 1000 then
    raise exception 'Tur sayısı 1–1000 arasında olmalı veya sınırsız bırakılmalı.';
  end if;
  if p_points_per_word not between 0 and 1000 then raise exception 'Kelime puanı 0–1000 arasında olmalı.'; end if;
  if char_length(coalesce(p_rules,'')) > 1000 then raise exception 'Kurallar en fazla 1000 karakter olabilir.'; end if;

  loop
    v_code := upper(substr(encode(gen_random_bytes(8),'hex'),1,6));
    exit when not exists(select 1 from public.word_chain_rooms where invite_code=v_code);
  end loop;

  insert into public.word_chain_rooms(
    invite_code,title,moderator_id,total_duration_seconds,words_per_player,
    points_per_word,require_unique_words,rules,max_players,
    turn_duration_seconds,max_rounds,turn_mode,current_slot,current_deadline_at
  )
  values(
    v_code,coalesce(nullif(btrim(p_title),''),'Canlı Kelime Zinciri'),auth.uid(),
    1800,500,p_points_per_word,coalesce(p_require_unique_words,true),coalesce(p_rules,''),
    p_max_players,p_turn_duration_seconds,p_max_rounds,
    case when p_turn_duration_seconds is null then 'untimed' else 'timed' end,0,null
  )
  returning * into v_room;

  insert into public.word_chain_room_players(room_id,user_id,position)
  values(v_room.id,auth.uid(),1);

  return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code);
end;
$$;
revoke all on function public.create_word_chain_room(text,integer,integer,integer,boolean,text,integer,integer,integer) from public,anon;
grant execute on function public.create_word_chain_room(text,integer,integer,integer,boolean,text,integer,integer,integer) to authenticated;

-- Remove the old overload so clients cannot accidentally create a legacy one-word-per-slot room.
drop function if exists public.create_word_chain_room(text,integer,integer,integer,boolean,text,integer);

create or replace function private.advance_word_chain_room(p_room_id uuid)
returns void
language plpgsql security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_player_count integer;
  v_max_turns integer;
  v_deadline timestamptz;
begin
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status <> 'running' or v_room.turn_mode='legacy' then return; end if;
  if v_room.turn_duration_seconds is null then return; end if;

  select count(*) into v_player_count from public.word_chain_room_players where room_id=p_room_id;
  if v_player_count < 2 then
    update public.word_chain_rooms set status='finished',finished_at=now(),current_deadline_at=null,updated_at=now()
    where id=p_room_id;
    return;
  end if;

  v_max_turns := case when v_room.max_rounds is null then null else v_player_count*v_room.max_rounds end;
  v_deadline := v_room.current_deadline_at;

  while v_deadline is not null and now() >= v_deadline loop
    v_room.current_slot := v_room.current_slot + 1;
    if v_max_turns is not null and v_room.current_slot >= v_max_turns then
      update public.word_chain_rooms
      set current_slot=v_room.current_slot,status='finished',finished_at=coalesce(finished_at,now()),
          current_deadline_at=null,updated_at=now()
      where id=p_room_id;
      return;
    end if;
    v_deadline := v_deadline + make_interval(secs=>v_room.turn_duration_seconds);
  end loop;

  update public.word_chain_rooms
  set current_slot=v_room.current_slot,current_deadline_at=v_deadline,updated_at=now()
  where id=p_room_id;
end;
$$;
revoke all on function private.advance_word_chain_room(uuid) from public,anon,authenticated;

create or replace function public.start_word_chain_room(p_room_id uuid)
returns void
language plpgsql security definer
set search_path=public,private
as $$
declare v_room public.word_chain_rooms%rowtype; v_count integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id is distinct from auth.uid() then
    raise exception 'Oyunu yalnızca moderatör başlatabilir.';
  end if;
  if v_room.status<>'waiting' then raise exception 'Oyun yalnızca bekleme odasından başlatılabilir.'; end if;
  select count(*) into v_count from public.word_chain_room_players where room_id=p_room_id;
  if v_count<>v_room.max_players then
    raise exception 'Oyunu başlatmak için oyuncu sayısı tamamlanmalı (% / %).',v_count,v_room.max_players;
  end if;
  update public.word_chain_rooms
  set status='running',turn_mode=case when turn_duration_seconds is null then 'untimed' else 'timed' end,
      current_slot=0,started_at=now(),
      current_deadline_at=case when turn_duration_seconds is null then null
        else now()+make_interval(secs=>turn_duration_seconds) end,
      paused_remaining_ms=null,finished_at=null,updated_at=now()
  where id=p_room_id;
end;
$$;
revoke all on function public.start_word_chain_room(uuid) from public,anon;
grant execute on function public.start_word_chain_room(uuid) to authenticated;

create or replace function public.submit_word_chain_room_word(p_room_id uuid,p_word text)
returns jsonb
language plpgsql security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_turn integer;
  v_player_id uuid;
  v_word text;
  v_normalized text;
  v_previous_word text;
  v_points integer;
  v_word_number integer;
  v_last_char text;
  v_first_char text;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' or v_room.turn_mode='legacy' then
    raise exception 'Oyun şu anda kelime kabul etmiyor.';
  end if;

  select count(*) into v_count from public.word_chain_room_players where room_id=p_room_id;
  if v_count<2 then raise exception 'Oyunda en az iki oyuncu olmalı.'; end if;
  v_turn:=v_room.current_slot+1;
  select user_id into v_player_id from public.word_chain_room_players
  where room_id=p_room_id and position=((v_turn-1)%v_count)+1;
  if v_player_id is distinct from auth.uid() then raise exception 'Şu an başka bir oyuncunun sırası.'; end if;
  if v_room.current_deadline_at is not null and now()>=v_room.current_deadline_at then
    raise exception 'Tur süren doldu.';
  end if;

  v_word:=btrim(coalesce(p_word,''));
  if v_word='' or char_length(v_word)>40 or v_word !~ '^[A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû]+$' then
    raise exception 'Yalnızca tek bir Türkçe kelime yazabilirsin (en fazla 40 harf).';
  end if;
  v_normalized:=lower(normalize(v_word,NFC));

  if not exists(
    select 1 from public.word_chain_dictionary_cache d
    where d.normalized_word=v_normalized and d.is_valid=true and d.expires_at>now()
  ) then
    raise exception 'Bu kelime sözlükte doğrulanmadı. Yeniden doğrula veya başka kelime dene.';
  end if;

  select word into v_previous_word from public.word_chain_room_entries
  where room_id=p_room_id and word is not null order by slot_number desc limit 1;

  if v_previous_word is not null then
    v_last_char:=lower(right(v_previous_word,1));
    v_first_char:=lower(left(v_word,1));
    if v_first_char<>v_last_char then
      raise exception 'Kelime zinciri hatalı: “%” harfiyle başlayan bir kelime yazmalısın.',upper(v_last_char);
    end if;
  end if;

  if v_room.require_unique_words and exists(
    select 1 from public.word_chain_room_entries
    where room_id=p_room_id and lower(normalize(word,NFC))=v_normalized
  ) then raise exception 'Bu kelime daha önce kullanıldı; başka bir kelime seç.'; end if;

  select count(*)+1 into v_word_number from public.word_chain_room_entries
  where room_id=p_room_id and player_id=auth.uid()
    and slot_number > coalesce((select max(e.slot_number) from public.word_chain_room_entries e
      join public.word_chain_room_players p on p.room_id=e.room_id and p.user_id=e.player_id
      where e.room_id=p_room_id and p.position=((v_turn-1)%v_count)+1),0);

  v_points:=v_room.points_per_word;
  insert into public.word_chain_room_entries(room_id,slot_number,player_id,player_word_number,word,points,submitted_at)
  values(p_room_id,coalesce((select max(slot_number)+1 from public.word_chain_room_entries where room_id=p_room_id),1),
    auth.uid(),v_word_number,v_word,v_points,now());

  update public.word_chain_room_players set score=score+v_points
  where room_id=p_room_id and user_id=auth.uid();

  return jsonb_build_object('accepted',true,'points',v_points,'turn',v_turn,'word',v_word);
end;
$$;
revoke all on function public.submit_word_chain_room_word(uuid,text) from public,anon;
grant execute on function public.submit_word_chain_room_word(uuid,text) to authenticated;

create or replace function public.finish_word_chain_turn(p_room_id uuid)
returns void
language plpgsql security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_turn integer;
  v_active uuid;
  v_max_turns integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun turu şu anda tamamlanamaz.'; end if;
  select count(*) into v_count from public.word_chain_room_players where room_id=p_room_id;
  v_turn:=v_room.current_slot+1;
  select user_id into v_active from public.word_chain_room_players
    where room_id=p_room_id and position=((v_turn-1)%v_count)+1;
  if auth.uid() is distinct from v_active and auth.uid() is distinct from v_room.moderator_id then
    raise exception 'Yalnızca sıradaki oyuncu veya moderatör turu bitirebilir.';
  end if;
  v_max_turns:=case when v_room.max_rounds is null then null else v_count*v_room.max_rounds end;
  if v_max_turns is not null and v_turn>=v_max_turns then
    update public.word_chain_rooms set current_slot=v_turn,status='finished',finished_at=now(),
      current_deadline_at=null,updated_at=now() where id=p_room_id;
  else
    update public.word_chain_rooms set current_slot=v_turn,
      current_deadline_at=case when turn_duration_seconds is null then null
        else now()+make_interval(secs=>turn_duration_seconds) end,
      updated_at=now() where id=p_room_id;
  end if;
end;
$$;
revoke all on function public.finish_word_chain_turn(uuid) from public,anon;
grant execute on function public.finish_word_chain_turn(uuid) to authenticated;

create or replace function public.get_word_chain_room_status(p_room_id uuid)
returns jsonb
language plpgsql security definer
set search_path=public,private
as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_turn integer;
  v_active uuid;
  v_name text;
  v_remaining bigint;
  v_max_turns integer;
begin
  if auth.uid() is null or not exists(
    select 1 from public.word_chain_room_players where room_id=p_room_id and user_id=auth.uid()
  ) then raise exception 'Bu oyun odasına erişimin yok.'; end if;

  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id;
  select count(*) into v_count from public.word_chain_room_players where room_id=p_room_id;
  v_turn:=v_room.current_slot+1;
  if v_room.status='running' and v_count>0 then
    select user_id into v_active from public.word_chain_room_players
      where room_id=p_room_id and position=((v_turn-1)%v_count)+1;
    select display_name into v_name from public.profiles where id=v_active;
    v_remaining:=case when v_room.current_deadline_at is null then null
      else greatest(0,floor(extract(epoch from (v_room.current_deadline_at-now()))*1000)) end;
  else
    v_remaining:=0;
  end if;
  v_max_turns:=case when v_room.max_rounds is null then null else v_count*v_room.max_rounds end;

  return jsonb_build_object(
    'room',to_jsonb(v_room),
    'players',(select coalesce(jsonb_agg(jsonb_build_object(
      'user_id',p.user_id,'display_name',coalesce(pr.display_name,'Oyuncu'),
      'position',p.position,'score',p.score) order by p.position),'[]'::jsonb)
      from public.word_chain_room_players p join public.profiles pr on pr.id=p.user_id where p.room_id=p_room_id),
    'entries',(select coalesce(jsonb_agg(jsonb_build_object(
      'slot_number',e.slot_number,'player_id',e.player_id,'display_name',coalesce(pr.display_name,'Oyuncu'),
      'player_word_number',e.player_word_number,'word',e.word,'points',e.points,'submitted_at',e.submitted_at)
      order by e.slot_number),'[]'::jsonb)
      from public.word_chain_room_entries e join public.profiles pr on pr.id=e.player_id where e.room_id=p_room_id),
    'active_player_id',v_active,'active_player_name',v_name,
    'remaining_ms',v_remaining,'turn_number',case when v_room.status='running' then v_turn else null end,
    'current_round',case when v_count>0 then ceil(v_turn::numeric/v_count) else null end,
    'total_rounds',v_room.max_rounds,'total_turns',v_max_turns,
    'last_word',(select word from public.word_chain_room_entries where room_id=p_room_id and word is not null order by slot_number desc limit 1),
    'next_letter',(select upper(right(word,1)) from public.word_chain_room_entries where room_id=p_room_id and word is not null order by slot_number desc limit 1)
  );
end;
$$;
revoke all on function public.get_word_chain_room_status(uuid) from public,anon;
grant execute on function public.get_word_chain_room_status(uuid) to authenticated;

create or replace function public.pause_word_chain_room(p_room_id uuid)
returns void
language plpgsql security definer
set search_path=public,private
as $$
declare v_room public.word_chain_rooms%rowtype;
begin
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id is distinct from auth.uid() then raise exception 'Oyunu yalnızca moderatör duraklatabilir.'; end if;
  if v_room.status<>'running' then raise exception 'Yalnızca devam eden oyun duraklatılabilir.'; end if;
  update public.word_chain_rooms
  set paused_remaining_ms=case when current_deadline_at is null then null
      else greatest(0,floor(extract(epoch from (current_deadline_at-now()))*1000))::integer end,
      status='paused',current_deadline_at=null,updated_at=now()
  where id=p_room_id;
end;
$$;
revoke all on function public.pause_word_chain_room(uuid) from public,anon;
grant execute on function public.pause_word_chain_room(uuid) to authenticated;

create or replace function public.resume_word_chain_room(p_room_id uuid)
returns void
language plpgsql security definer
set search_path=public,private
as $$
declare v_room public.word_chain_rooms%rowtype;
begin
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id is distinct from auth.uid() then raise exception 'Oyunu yalnızca moderatör sürdürebilir.'; end if;
  if v_room.status<>'paused' then raise exception 'Oyun duraklatılmış değil.'; end if;
  update public.word_chain_rooms
  set status='running',
      current_deadline_at=case when turn_duration_seconds is null then null
        else now()+make_interval(secs=>coalesce(paused_remaining_ms,0)/1000.0) end,
      paused_remaining_ms=null,updated_at=now()
  where id=p_room_id;
end;
$$;
revoke all on function public.resume_word_chain_room(uuid) from public,anon;
grant execute on function public.resume_word_chain_room(uuid) to authenticated;

-- Existing end-game RPC remains moderator-only; re-create it with an explicit auth guard.
create or replace function public.end_word_chain_room(p_room_id uuid)
returns void language plpgsql security definer set search_path=public,private as $$
begin
  update public.word_chain_rooms set status='finished',finished_at=now(),current_deadline_at=null,updated_at=now()
  where id=p_room_id and moderator_id=auth.uid() and status in ('waiting','running','paused');
  if not found then raise exception 'Oyunu bitirme yetkin yok veya oyun zaten sona ermiş.'; end if;
end;
$$;
revoke all on function public.end_word_chain_room(uuid) from public,anon;
grant execute on function public.end_word_chain_room(uuid) to authenticated;
