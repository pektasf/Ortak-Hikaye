-- Secure, server-selected Turkish hangman rooms.
create table if not exists private.hangman_dictionary (
  word text primary key,
  category text not null,
  is_active boolean not null default true,
  constraint hangman_dictionary_word_length check (char_length(word) between 4 and 14)
);

insert into private.hangman_dictionary(word, category) values
('kelebek','Hayvanlar'),('kaplumbağa','Hayvanlar'),('penguen','Hayvanlar'),('yunus','Hayvanlar'),('zürafa','Hayvanlar'),
('kirpi','Hayvanlar'),('sincap','Hayvanlar'),('leylek','Hayvanlar'),('papatya','Doğa'),('menekşe','Doğa'),
('lavanta','Doğa'),('çamlık','Doğa'),('orman','Doğa'),('şelale','Doğa'),('gökkuşağı','Doğa'),
('yağmur','Doğa'),('şimşek','Doğa'),('bulut','Doğa'),('deniz','Doğa'),('okyanus','Doğa'),
('pusula','Eşyalar'),('dürbün','Eşyalar'),('anahtar','Eşyalar'),('makas','Eşyalar'),('çerçeve','Eşyalar'),
('merdiven','Eşyalar'),('valiz','Eşyalar'),('şemsiye','Eşyalar'),('termos','Eşyalar'),('fener','Eşyalar'),
('kütüphane','Mekânlar'),('istasyon','Mekânlar'),('tiyatro','Mekânlar'),('müze','Mekânlar'),('hastane','Mekânlar'),
('liman','Mekânlar'),('atölye','Mekânlar'),('saray','Mekânlar'),('bahçe','Mekânlar'),('koridor','Mekânlar'),
('pencere','Ev ve yaşam'),('koltuk','Ev ve yaşam'),('balkon','Ev ve yaşam'),('mutfak','Ev ve yaşam'),('perde','Ev ve yaşam'),
('yastık','Ev ve yaşam'),('halı','Ev ve yaşam'),('dolap','Ev ve yaşam'),('tabak','Ev ve yaşam'),('kaşık','Ev ve yaşam'),
('kitap','Kültür'),('roman','Kültür'),('şiir','Kültür'),('sahne','Kültür'),('heykel','Kültür'),
('ressam','Kültür'),('nota','Kültür'),('melodi','Kültür'),('kamera','Kültür'),('masal','Kültür'),
('bisiklet','Ulaşım'),('vapur','Ulaşım'),('tramvay','Ulaşım'),('uçak','Ulaşım'),('tren','Ulaşım'),
('otobüs','Ulaşım'),('gemi','Ulaşım'),('taksi','Ulaşım'),('kayık','Ulaşım'),('roket','Ulaşım'),
('karpuz','Yiyecekler'),('çilek','Yiyecekler'),('kiraz','Yiyecekler'),('portakal','Yiyecekler'),('mandalina','Yiyecekler'),
('patlıcan','Yiyecekler'),('ıspanak','Yiyecekler'),('mercimek','Yiyecekler'),('fasulye','Yiyecekler'),('nohut','Yiyecekler'),
('doktor','Meslekler'),('mimar','Meslekler'),('terzi','Meslekler'),('pilot','Meslekler'),('çiftçi','Meslekler'),
('marangoz','Meslekler'),('ressam','Meslekler'),('eczacı','Meslekler'),('avukat','Meslekler'),('gazeteci','Meslekler'),
('güneş','Genel'),('yıldız','Genel'),('zaman','Genel'),('hatıra','Genel'),('özgürlük','Genel'),
('macera','Genel'),('sürpriz','Genel'),('bulmaca','Genel'),('dostluk','Genel'),('keşif','Genel')
on conflict (word) do update set category=excluded.category,is_active=true;

create table if not exists public.hangman_rooms (
  id uuid primary key default extensions.gen_random_uuid(),
  invite_code text not null unique,
  title text not null default 'Adam Asmaca',
  moderator_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'waiting' check (status in ('waiting','running','finished')),
  max_players integer not null default 4 check (max_players between 2 and 8),
  current_turn_position integer not null default 1 check (current_turn_position > 0),
  wrong_guesses integer not null default 0 check (wrong_guesses between 0 and 6),
  winner_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create table if not exists public.hangman_room_players (
  room_id uuid not null references public.hangman_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  position integer not null check (position > 0),
  score integer not null default 0 check (score >= 0),
  joined_at timestamptz not null default now(),
  primary key(room_id,user_id),
  unique(room_id,position)
);

create table if not exists public.hangman_room_guesses (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.hangman_rooms(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  letter text not null check (char_length(letter)=1),
  is_correct boolean not null,
  created_at timestamptz not null default now(),
  unique(room_id,letter)
);

create table if not exists private.hangman_room_secrets (
  room_id uuid primary key references public.hangman_rooms(id) on delete cascade,
  secret_word text not null,
  category text not null,
  guessed_letters text[] not null default '{}'
);

alter table public.hangman_rooms enable row level security;
alter table public.hangman_room_players enable row level security;
alter table public.hangman_room_guesses enable row level security;
revoke all on public.hangman_rooms, public.hangman_room_players, public.hangman_room_guesses from anon, authenticated;
revoke all on private.hangman_dictionary, private.hangman_room_secrets from anon, authenticated;
grant usage on schema public to authenticated;

create or replace function public.create_hangman_room(p_title text default 'Adam Asmaca', p_max_players integer default 4)
returns jsonb language plpgsql security definer set search_path=public,private,extensions as $$
declare v_room public.hangman_rooms%rowtype; v_code text;
begin
  if auth.uid() is null then raise exception 'Oda oluşturmak için giriş yapmalısın.'; end if;
  if p_max_players not between 2 and 8 then raise exception 'Oyuncu sayısı 2–8 arasında olmalı.'; end if;
  loop
    v_code:=upper(substr(encode(extensions.gen_random_bytes(8),'hex'),1,6));
    exit when not exists(select 1 from public.hangman_rooms where invite_code=v_code);
  end loop;
  insert into public.hangman_rooms(invite_code,title,moderator_id,max_players)
  values(v_code,coalesce(nullif(btrim(p_title),''),'Adam Asmaca'),auth.uid(),p_max_players)
  returning * into v_room;
  insert into public.hangman_room_players(room_id,user_id,position) values(v_room.id,auth.uid(),1);
  return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code);
end $$;

create or replace function public.join_hangman_room(p_invite_code text)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare v_room public.hangman_rooms%rowtype; v_position integer;
begin
  if auth.uid() is null then raise exception 'Oyuna katılmak için giriş yapmalısın.'; end if;
  select * into v_room from public.hangman_rooms where invite_code=upper(btrim(p_invite_code)) for update;
  if not found then raise exception 'Bu davet koduyla bir oyun bulunamadı.'; end if;
  if v_room.status<>'waiting' then raise exception 'Bu oyun artık oyuncu kabul etmiyor.'; end if;
  if exists(select 1 from public.hangman_room_players where room_id=v_room.id and user_id=auth.uid()) then return v_room.id; end if;
  select coalesce(max(position),0)+1 into v_position from public.hangman_room_players where room_id=v_room.id;
  if v_position>v_room.max_players then raise exception 'Oyun odası dolu.'; end if;
  insert into public.hangman_room_players(room_id,user_id,position) values(v_room.id,auth.uid(),v_position);
  return v_room.id;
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
  select * into v_word from private.hangman_dictionary where is_active and char_length(word) between 4 and 12 order by random() limit 1;
  if not found then raise exception 'Sözlükte kullanılabilir kelime bulunamadı.'; end if;
  insert into private.hangman_room_secrets(room_id,secret_word,category,guessed_letters)
  values(p_room_id,v_word.word,v_word.category,'{}')
  on conflict(room_id) do update set secret_word=excluded.secret_word,category=excluded.category,guessed_letters='{}';
  update public.hangman_rooms set status='running',started_at=now(),wrong_guesses=0,current_turn_position=1,winner_id=null where id=p_room_id;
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
  select user_id into v_player from public.hangman_room_players where room_id=p_room_id and position=v_room.current_turn_position;
  return jsonb_build_object(
    'room',jsonb_build_object('id',v_room.id,'invite_code',v_room.invite_code,'title',v_room.title,'moderator_id',v_room.moderator_id,'status',v_room.status,'max_players',v_room.max_players,'current_turn_position',v_room.current_turn_position,'wrong_guesses',v_room.wrong_guesses,'winner_id',v_room.winner_id,'started_at',v_room.started_at,'finished_at',v_room.finished_at),
    'masked_word',case when v_room.status='finished' then v_secret.secret_word else (select string_agg(case when upper(ch) = any(v_secret.guessed_letters) then ch else '_' end,' ' order by ord) from regexp_split_to_table(v_secret.secret_word,'') with ordinality as x(ch,ord) where ch<>'') end,
    'category',v_secret.category,
    'guessed_letters',to_jsonb(coalesce(v_secret.guessed_letters,'{}')),
    'players',(select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'display_name',coalesce(pr.display_name,'Oyuncu'),'position',p.position,'score',p.score) order by p.position),'[]'::jsonb) from public.hangman_room_players p join public.profiles pr on pr.id=p.user_id where p.room_id=p_room_id),
    'guesses',(select coalesce(jsonb_agg(jsonb_build_object('letter',g.letter,'is_correct',g.is_correct,'player_id',g.player_id,'display_name',coalesce(pr.display_name,'Oyuncu'),'created_at',g.created_at) order by g.id),'[]'::jsonb) from public.hangman_room_guesses g join public.profiles pr on pr.id=g.player_id where g.room_id=p_room_id),
    'active_player_id',v_player,
    'secret_revealed',v_room.status='finished'
  );
end $$;

create or replace function public.guess_hangman_letter(p_room_id uuid,p_letter text)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare v_room public.hangman_rooms%rowtype; v_secret private.hangman_room_secrets%rowtype; v_letter text; v_correct boolean; v_next integer; v_count integer; v_won boolean;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  select * into v_room from public.hangman_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun harf tahmini kabul etmiyor.'; end if;
  select user_id into v_room.winner_id from public.hangman_room_players where room_id=p_room_id and position=v_room.current_turn_position;
  if v_room.winner_id is distinct from auth.uid() then raise exception 'Şu an başka bir oyuncunun sırası.'; end if;
  v_letter:=upper(btrim(coalesce(p_letter,'')));
  if char_length(v_letter)<>1 or v_letter !~ '^[A-ZÇĞİÖŞÜ]$' then raise exception 'Tek bir Türkçe harf seçmelisin.'; end if;
  select * into v_secret from private.hangman_room_secrets where room_id=p_room_id for update;
  if v_letter=any(v_secret.guessed_letters) then raise exception 'Bu harf zaten tahmin edildi.'; end if;
  v_correct:=position(v_letter in upper(v_secret.secret_word))>0;
  update private.hangman_room_secrets set guessed_letters=array_append(guessed_letters,v_letter) where room_id=p_room_id;
  insert into public.hangman_room_guesses(room_id,player_id,letter,is_correct) values(p_room_id,auth.uid(),v_letter,v_correct);
  if v_correct then update public.hangman_room_players set score=score+1 where room_id=p_room_id and user_id=auth.uid(); end if;
  update public.hangman_rooms set wrong_guesses=wrong_guesses+case when v_correct then 0 else 1 end where id=p_room_id returning * into v_room;
  select bool_and(upper(ch)=any(array_append(v_secret.guessed_letters,v_letter))) into v_won
  from regexp_split_to_table(v_secret.secret_word,'') as x(ch) where ch<>'';
  if coalesce(v_won,false) then
    update public.hangman_rooms set status='finished',finished_at=now(),winner_id=auth.uid() where id=p_room_id;
    update public.hangman_room_players set score=score+5 where room_id=p_room_id and user_id=auth.uid();
  elsif v_room.wrong_guesses>=6 then
    update public.hangman_rooms set status='finished',finished_at=now() where id=p_room_id;
  else
    select count(*)::integer into v_count from public.hangman_room_players where room_id=p_room_id;
    v_next:=v_room.current_turn_position+1;
    if v_next>v_count then v_next:=1; end if;
    update public.hangman_rooms set current_turn_position=v_next where id=p_room_id;
  end if;
  return jsonb_build_object('correct',v_correct,'finished',v_won or v_room.wrong_guesses>=6);
end $$;

create or replace function public.end_hangman_room(p_room_id uuid)
returns void language plpgsql security definer set search_path=public,private as $$
begin
  update public.hangman_rooms set status='finished',finished_at=now()
  where id=p_room_id and moderator_id=auth.uid() and status in ('waiting','running');
  if not found then raise exception 'Oyunu bitirme yetkin yok veya oyun zaten bitmiş.'; end if;
end $$;

revoke all on function public.create_hangman_room(text,integer) from public,anon;
revoke all on function public.join_hangman_room(text) from public,anon;
revoke all on function public.start_hangman_room(uuid) from public,anon;
revoke all on function public.get_hangman_room_status(uuid) from public,anon;
revoke all on function public.guess_hangman_letter(uuid,text) from public,anon;
revoke all on function public.end_hangman_room(uuid) from public,anon;
grant execute on function public.create_hangman_room(text,integer) to authenticated;
grant execute on function public.join_hangman_room(text) to authenticated;
grant execute on function public.start_hangman_room(uuid) to authenticated;
grant execute on function public.get_hangman_room_status(uuid) to authenticated;
grant execute on function public.guess_hangman_letter(uuid,text) to authenticated;
grant execute on function public.end_hangman_room(uuid) to authenticated;


-- Each player's turn has one fixed starting letter and at most three words.
create or replace function public.submit_word_chain_room_word(p_room_id uuid, p_word text)
returns jsonb language plpgsql security definer set search_path=public,private as $function$
declare
  v_room public.word_chain_rooms%rowtype;
  v_count integer;
  v_player_id uuid;
  v_word text;
  v_normalized text;
  v_previous text;
  v_previous_normalized text;
  v_required_letter text;
  v_points integer;
  v_slot integer;
  v_turn_number integer;
  v_word_index integer;
  v_first_turn_word text;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.status<>'running' then raise exception 'Oyun şu anda kelime kabul etmiyor.'; end if;

  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id and is_active=true;
  select user_id into v_player_id from public.word_chain_room_players
  where room_id=p_room_id and position=v_room.current_turn_position and is_active=true;
  if v_player_id is distinct from auth.uid() then raise exception 'Şu an başka bir oyuncunun sırası.'; end if;
  if v_room.turn_deadline_at is not null and now()>=v_room.turn_deadline_at then
    raise exception 'Tur süren doldu; sıradaki oyuncuya geçildi.';
  end if;

  v_word:=btrim(coalesce(p_word,''));
  if v_word='' or char_length(v_word)>40 or v_word !~ '^[[:alpha:]]+$' then
    raise exception 'Yalnızca tek bir kelime yazabilirsin (1–40 harf).';
  end if;
  v_normalized:=private.normalize_word_chain_word(v_word);
  if not exists(select 1 from public.word_chain_dictionary_cache d
    where d.normalized_word=v_normalized and d.is_valid=true and d.expires_at>now()) then
    raise exception 'Bu kelime TDK Güncel Türkçe Sözlükte doğrulanmadı. Sözlük bağlantısı yoksa tekrar deneyebilirsin.';
  end if;
  if v_room.require_unique_words and exists(select 1 from public.word_chain_room_entries e
    where e.room_id=p_room_id and private.normalize_word_chain_word(e.word)=v_normalized) then
    raise exception 'Bu kelime daha önce kullanıldı; başka bir kelime seç.';
  end if;

  v_turn_number:=(v_room.current_round-1)*v_count+v_room.current_turn_position;
  select count(*)::integer+1 into v_word_index from public.word_chain_room_entries
  where room_id=p_room_id and turn_number=v_turn_number;
  if v_word_index>3 then raise exception 'Bir turda en fazla 3 kelime yazabilirsin.'; end if;

  if v_word_index=1 then
    select word into v_previous from public.word_chain_room_entries
    where room_id=p_room_id and word is not null order by slot_number desc limit 1;
    v_previous:=coalesce(v_previous,v_room.chain_seed_word);
    v_previous_normalized:=regexp_replace(private.normalize_word_chain_word(v_previous),'[^[:alpha:]]','','g');
    v_required_letter:=right(v_previous_normalized,1);
  else
    select word into v_first_turn_word from public.word_chain_room_entries
    where room_id=p_room_id and turn_number=v_turn_number and word is not null
    order by word_index_in_turn asc,slot_number asc limit 1;
    v_required_letter:=left(regexp_replace(private.normalize_word_chain_word(v_first_turn_word),'[^[:alpha:]]','','g'),1);
  end if;

  if left(v_normalized,1)<>v_required_letter then
    raise exception using message='Bu turdaki bütün kelimeler "'||upper(v_required_letter)||'" harfiyle başlamalı.';
  end if;

  v_slot:=v_room.current_slot+1;
  v_points:=v_room.points_per_word;
  insert into public.word_chain_room_entries(room_id,slot_number,player_id,player_word_number,word,points,submitted_at,turn_number,word_index_in_turn)
  values(p_room_id,v_slot,auth.uid(),v_word_index,v_word,v_points,now(),v_turn_number,v_word_index);
  update public.word_chain_room_players set score=score+v_points where room_id=p_room_id and user_id=auth.uid() and is_active=true;
  update public.word_chain_rooms set current_slot=v_slot,updated_at=now() where id=p_room_id;
  return jsonb_build_object('accepted',true,'points',v_points,'slot',v_slot,'word_index_in_turn',v_word_index,'max_words_per_turn',3);
end;
$function$;
revoke all on function public.submit_word_chain_room_word(uuid,text) from public,anon;
grant execute on function public.submit_word_chain_room_word(uuid,text) to authenticated;
