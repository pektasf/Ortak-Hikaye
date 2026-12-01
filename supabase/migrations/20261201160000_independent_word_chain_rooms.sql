-- Independent, real-time word-chain rooms. Existing story-based word-chain data is retained.
create table if not exists public.word_chain_rooms (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique,
  title text not null default 'Canlı Kelime Zinciri' check (char_length(title) between 1 and 100),
  moderator_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'waiting' check (status in ('waiting','running','paused','finished')),
  total_duration_seconds integer not null check (total_duration_seconds between 30 and 1800),
  words_per_player integer not null check (words_per_player between 1 and 500),
  points_per_word integer not null default 10 check (points_per_word between 0 and 1000),
  require_unique_words boolean not null default true,
  rules text not null default '' check (char_length(rules) <= 1000),
  current_slot integer not null default 0 check (current_slot >= 0),
  started_at timestamptz,
  current_deadline_at timestamptz,
  paused_remaining_ms integer,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.word_chain_room_players (
  room_id uuid not null references public.word_chain_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  position integer not null check (position > 0),
  score integer not null default 0 check (score >= 0),
  joined_at timestamptz not null default now(),
  primary key (room_id,user_id),
  unique (room_id,position)
);

create table if not exists public.word_chain_room_entries (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.word_chain_rooms(id) on delete cascade,
  slot_number integer not null check (slot_number > 0),
  player_id uuid not null references public.profiles(id) on delete cascade,
  player_word_number integer not null check (player_word_number > 0),
  word text,
  points integer not null default 0 check (points >= 0),
  submitted_at timestamptz,
  unique (room_id,slot_number)
);

alter table public.word_chain_rooms enable row level security;
alter table public.word_chain_room_players enable row level security;
alter table public.word_chain_room_entries enable row level security;

create or replace function private.is_word_chain_room_member(p_room_id uuid)
returns boolean language sql stable security definer set search_path=public,private as $member$
  select exists(select 1 from public.word_chain_room_players p
    where p.room_id=p_room_id and p.user_id=(select auth.uid()));
$member$;
revoke all on function private.is_word_chain_room_member(uuid) from public,anon;
grant execute on function private.is_word_chain_room_member(uuid) to authenticated;

drop policy if exists "Room members read rooms" on public.word_chain_rooms;
create policy "Room members read rooms" on public.word_chain_rooms for select to authenticated
using (private.is_word_chain_room_member(id));
drop policy if exists "Room members read players" on public.word_chain_room_players;
create policy "Room members read players" on public.word_chain_room_players for select to authenticated
using (private.is_word_chain_room_member(room_id));
drop policy if exists "Room members read entries" on public.word_chain_room_entries;
create policy "Room members read entries" on public.word_chain_room_entries for select to authenticated
using (private.is_word_chain_room_member(room_id));

grant select on public.word_chain_rooms, public.word_chain_room_players, public.word_chain_room_entries to authenticated;

create or replace function private.word_chain_slot_deadline(
  p_started_at timestamptz, p_total_seconds integer, p_slot integer, p_total_slots integer
) returns timestamptz
language sql immutable set search_path=public,private as $$
  select p_started_at + make_interval(secs =>
    (p_total_seconds::numeric * p_slot / p_total_slots)::double precision
  );
$$;

create or replace function private.advance_word_chain_room(p_room_id uuid)
returns void language plpgsql security definer set search_path=public,private as $$
declare
  v_room public.word_chain_rooms%rowtype;
  v_player_count integer;
  v_total_slots integer;
  v_next_slot integer;
  v_player_id uuid;
  v_word_number integer;
  v_deadline timestamptz;
begin
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status <> 'running' then return; end if;
  select count(*) into v_player_count from public.word_chain_room_players where room_id=p_room_id;
  if v_player_count < 2 then
    update public.word_chain_rooms set status='finished',finished_at=now(),current_deadline_at=null,updated_at=now() where id=p_room_id;
    return;
  end if;
  v_total_slots := v_player_count * v_room.words_per_player;
  while v_room.current_slot < v_total_slots loop
    v_deadline := private.word_chain_slot_deadline(v_room.started_at,v_room.total_duration_seconds,v_room.current_slot+1,v_total_slots);
    exit when now() < v_deadline;
    v_next_slot := v_room.current_slot+1;
    select user_id into v_player_id from public.word_chain_room_players
      where room_id=p_room_id and position=((v_next_slot-1) % v_player_count)+1;
    v_word_number := ((v_next_slot-1) / v_player_count)+1;
    insert into public.word_chain_room_entries(room_id,slot_number,player_id,player_word_number,word,points)
      values(p_room_id,v_next_slot,v_player_id,v_word_number,null,0)
      on conflict (room_id,slot_number) do nothing;
    update public.word_chain_rooms set current_slot=v_next_slot,updated_at=now()
      where id=p_room_id returning * into v_room;
  end loop;
  if v_room.current_slot >= v_total_slots then
    update public.word_chain_rooms set status='finished',finished_at=coalesce(finished_at,now()),current_deadline_at=null,updated_at=now()
      where id=p_room_id;
  else
    update public.word_chain_rooms set current_deadline_at=
      private.word_chain_slot_deadline(started_at,total_duration_seconds,current_slot+1,v_total_slots),
      updated_at=now() where id=p_room_id;
  end if;
end;
$$;
revoke all on function private.advance_word_chain_room(uuid) from public,anon,authenticated;

create or replace function public.create_word_chain_room(
  p_title text, p_total_duration_seconds integer, p_words_per_player integer,
  p_points_per_word integer default 10, p_require_unique_words boolean default true, p_rules text default ''
) returns jsonb language plpgsql security definer set search_path=public,private as $$
declare v_room public.word_chain_rooms%rowtype; v_code text;
begin
  if auth.uid() is null then raise exception 'Oda oluşturmak için giriş yapmalısın.'; end if;
  if p_total_duration_seconds not between 30 and 1800 then raise exception 'Oyun süresi 30 saniye ile 30 dakika arasında olmalı.'; end if;
  if p_words_per_player not between 1 and 500 then raise exception 'Oyuncu başına kelime sayısı 1–500 arasında olmalı.'; end if;
  if p_points_per_word not between 0 and 1000 then raise exception 'Kelime puanı 0–1000 arasında olmalı.'; end if;
  if char_length(coalesce(p_rules,''))>1000 then raise exception 'Kurallar en fazla 1000 karakter olabilir.'; end if;
  loop
    v_code := upper(substr(encode(gen_random_bytes(8),'hex'),1,6));
    exit when not exists(select 1 from public.word_chain_rooms where invite_code=v_code);
  end loop;
  insert into public.word_chain_rooms(invite_code,title,moderator_id,total_duration_seconds,words_per_player,points_per_word,require_unique_words,rules)
  values(v_code,coalesce(nullif(btrim(p_title),''),'Canlı Kelime Zinciri'),auth.uid(),p_total_duration_seconds,p_words_per_player,p_points_per_word,coalesce(p_require_unique_words,true),coalesce(p_rules,''))
  returning * into v_room;
  insert into public.word_chain_room_players(room_id,user_id,position) values(v_room.id,auth.uid(),1);
  return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code);
end;
$$;
revoke all on function public.create_word_chain_room(text,integer,integer,integer,boolean,text) from public,anon;
grant execute on function public.create_word_chain_room(text,integer,integer,integer,boolean,text) to authenticated;

create or replace function public.join_word_chain_room(p_invite_code text)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare v_room public.word_chain_rooms%rowtype; v_position integer;
begin
  if auth.uid() is null then raise exception 'Odaya katılmak için giriş yapmalısın.'; end if;
  select * into v_room from public.word_chain_rooms where invite_code=upper(btrim(p_invite_code)) for update;
  if not found then raise exception 'Davet kodu geçersiz.'; end if;
  if v_room.status <> 'waiting' then
    if exists(select 1 from public.word_chain_room_players where room_id=v_room.id and user_id=auth.uid()) then return v_room.id; end if;
    raise exception 'Bu oyun başlamış veya sona ermiş; yeni oyuncu katılamaz.';
  end if;
  if exists(select 1 from public.word_chain_room_players where room_id=v_room.id and user_id=auth.uid()) then return v_room.id; end if;
  select coalesce(max(position),0)+1 into v_position from public.word_chain_room_players where room_id=v_room.id;
  if v_position>50 then raise exception 'Bir oyun odasına en fazla 50 oyuncu katılabilir.'; end if;
  insert into public.word_chain_room_players(room_id,user_id,position) values(v_room.id,auth.uid(),v_position);
  return v_room.id;
end;
$$;
revoke all on function public.join_word_chain_room(text) from public,anon;
grant execute on function public.join_word_chain_room(text) to authenticated;

create or replace function public.start_word_chain_room(p_room_id uuid)
returns void language plpgsql security definer set search_path=public,private as $$
declare v_room public.word_chain_rooms%rowtype; v_count integer; v_slots integer; v_slot_ms numeric;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id<>auth.uid() then raise exception 'Oyunu yalnızca moderatör başlatabilir.'; end if;
  if v_room.status<>'waiting' then raise exception 'Oyun yalnızca bekleme odasından başlatılabilir.'; end if;
  select count(*) into v_count from public.word_chain_room_players where room_id=p_room_id;
  if v_count<2 then raise exception 'Oyunu başlatmak için en az 2 oyuncu gerekli.'; end if;
  v_slots:=v_count*v_room.words_per_player;
  v_slot_ms:=v_room.total_duration_seconds*1000::numeric/v_slots;
  if v_slot_ms<3000 then
    raise exception 'Bu ayarlarda kelime başına süre 3 saniyenin altında. Oyuncu veya kelime sayısını azalt ya da oyun süresini artır.';
  end if;
  update public.word_chain_rooms set status='running',started_at=now(),current_slot=0,
    current_deadline_at=private.word_chain_slot_deadline(now(),v_room.total_duration_seconds,1,v_slots),
    updated_at=now() where id=p_room_id;
end;
$$;
revoke all on function public.start_word_chain_room(uuid) from public,anon;
grant execute on function public.start_word_chain_room(uuid) to authenticated;

create or replace function public.submit_word_chain_room_word(p_room_id uuid,p_word text)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare
  v_room public.word_chain_rooms%rowtype; v_count integer; v_slots integer; v_slot integer;
  v_player_id uuid; v_word_number integer; v_word text; v_points integer;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun şu anda kelime kabul etmiyor.'; end if;
  select count(*) into v_count from public.word_chain_room_players where room_id=p_room_id;
  v_slots:=v_count*v_room.words_per_player;
  v_slot:=v_room.current_slot+1;
  select user_id into v_player_id from public.word_chain_room_players
    where room_id=p_room_id and position=((v_slot-1)%v_count)+1;
  if v_player_id is distinct from auth.uid() then raise exception 'Şu an başka bir oyuncunun sırası.'; end if;
  v_word:=btrim(coalesce(p_word,''));
  if v_word='' or v_word ~ '\s' or char_length(v_word)>40 then raise exception 'Tek bir kelime yazmalısın (en fazla 40 karakter).'; end if;
  if v_room.require_unique_words and exists(select 1 from public.word_chain_room_entries where room_id=p_room_id and lower(word)=lower(v_word)) then
    raise exception 'Bu kelime daha önce kullanıldı; başka bir kelime seç.';
  end if;
  if now()>=private.word_chain_slot_deadline(v_room.started_at,v_room.total_duration_seconds,v_slot,v_slots) then
    raise exception 'Süren doldu; bu kelime için puan alamadın.';
  end if;
  v_word_number:=((v_slot-1)/v_count)+1;
  v_points:=v_room.points_per_word;
  insert into public.word_chain_room_entries(room_id,slot_number,player_id,player_word_number,word,points,submitted_at)
    values(p_room_id,v_slot,auth.uid(),v_word_number,v_word,v_points,now());
  update public.word_chain_room_players set score=score+v_points where room_id=p_room_id and user_id=auth.uid();
  update public.word_chain_rooms set current_slot=v_slot,updated_at=now() where id=p_room_id;
  if v_slot>=v_slots then
    update public.word_chain_rooms set status='finished',finished_at=now(),current_deadline_at=null,updated_at=now() where id=p_room_id;
  else
    update public.word_chain_rooms set current_deadline_at=private.word_chain_slot_deadline(started_at,total_duration_seconds,v_slot+1,v_slots),updated_at=now() where id=p_room_id;
  end if;
  return jsonb_build_object('accepted',true,'points',v_points,'slot',v_slot);
end;
$$;
revoke all on function public.submit_word_chain_room_word(uuid,text) from public,anon;
grant execute on function public.submit_word_chain_room_word(uuid,text) to authenticated;

create or replace function public.get_word_chain_room_status(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare v_room public.word_chain_rooms%rowtype; v_count integer; v_slots integer; v_next integer; v_active uuid; v_name text; v_remaining bigint;
begin
  if auth.uid() is null or not exists(select 1 from public.word_chain_room_players where room_id=p_room_id and user_id=auth.uid()) then
    raise exception 'Bu oyun odasına erişimin yok.';
  end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id;
  select count(*) into v_count from public.word_chain_room_players where room_id=p_room_id;
  v_slots:=v_count*v_room.words_per_player;
  v_next:=case when v_room.status='running' then v_room.current_slot+1 else v_room.current_slot end;
  if v_room.status='running' and v_next between 1 and v_slots then
    select user_id into v_active from public.word_chain_room_players where room_id=p_room_id and position=((v_next-1)%v_count)+1;
    select display_name into v_name from public.profiles where id=v_active;
    v_remaining:=greatest(0,floor(extract(epoch from (v_room.current_deadline_at-now()))*1000));
  else v_remaining:=0;
  end if;
  return jsonb_build_object(
    'room',to_jsonb(v_room),
    'players',(select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'display_name',coalesce(pr.display_name,'Oyuncu'),'position',p.position,'score',p.score) order by p.position),'[]'::jsonb)
      from public.word_chain_room_players p join public.profiles pr on pr.id=p.user_id where p.room_id=p_room_id),
    'entries',(select coalesce(jsonb_agg(jsonb_build_object('slot_number',e.slot_number,'player_id',e.player_id,'display_name',coalesce(pr.display_name,'Oyuncu'),'player_word_number',e.player_word_number,'word',e.word,'points',e.points,'submitted_at',e.submitted_at) order by e.slot_number),'[]'::jsonb)
      from public.word_chain_room_entries e join public.profiles pr on pr.id=e.player_id where e.room_id=p_room_id),
    'active_player_id',v_active,'active_player_name',v_name,'remaining_ms',v_remaining,
    'total_slots',v_slots,'slot_duration_ms',case when v_slots>0 then floor(v_room.total_duration_seconds*1000::numeric/v_slots) else 0 end
  );
end;
$$;
revoke all on function public.get_word_chain_room_status(uuid) from public,anon;
grant execute on function public.get_word_chain_room_status(uuid) to authenticated;

create or replace function public.pause_word_chain_room(p_room_id uuid)
returns void language plpgsql security definer set search_path=public,private as $$
declare v_room public.word_chain_rooms%rowtype;
begin
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id is distinct from auth.uid() then raise exception 'Oyunu yalnızca moderatör duraklatabilir.'; end if;
  if v_room.status<>'running' then raise exception 'Yalnızca devam eden oyun duraklatılabilir.'; end if;
  update public.word_chain_rooms set paused_remaining_ms=greatest(0,floor(extract(epoch from (current_deadline_at-now()))*1000)),
    status='paused',current_deadline_at=null,updated_at=now() where id=p_room_id;
end;
$$;
revoke all on function public.pause_word_chain_room(uuid) from public,anon;
grant execute on function public.pause_word_chain_room(uuid) to authenticated;

create or replace function public.resume_word_chain_room(p_room_id uuid)
returns void language plpgsql security definer set search_path=public,private as $$
declare v_room public.word_chain_rooms%rowtype;
begin
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id is distinct from auth.uid() then raise exception 'Oyunu yalnızca moderatör sürdürebilir.'; end if;
  if v_room.status<>'paused' then raise exception 'Oyun duraklatılmış değil.'; end if;
  update public.word_chain_rooms set status='running',
    started_at=now()+make_interval(secs=>coalesce(paused_remaining_ms,0)/1000.0)
      - make_interval(secs=>(total_duration_seconds::numeric*(current_slot+1) /
        (select count(*)*words_per_player from public.word_chain_room_players where room_id=p_room_id))::double precision),
    current_deadline_at=now()+make_interval(secs=>coalesce(paused_remaining_ms,0)/1000.0),
    paused_remaining_ms=null,updated_at=now() where id=p_room_id;
end;
$$;
revoke all on function public.resume_word_chain_room(uuid) from public,anon;
grant execute on function public.resume_word_chain_room(uuid) to authenticated;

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

do $$
begin
  alter publication supabase_realtime add table public.word_chain_rooms;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.word_chain_room_players;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.word_chain_room_entries;
exception when duplicate_object then null;
end $$;
