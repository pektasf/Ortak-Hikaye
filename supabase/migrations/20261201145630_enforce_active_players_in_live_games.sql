
create or replace function public.submit_story_chain_contribution(p_room_id uuid,p_text text)
returns jsonb language plpgsql security definer
set search_path to 'public','private'
as $function$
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
  if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
  perform private.advance_word_chain_room(p_room_id);
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.game_mode<>'story_chain' or v_room.status<>'running' then
    raise exception 'Bu oda şu anda hikâye katkısı kabul etmiyor.';
  end if;

  select count(*)::integer into v_count from public.word_chain_room_players
  where room_id=p_room_id and is_active=true;
  if v_count<>4 or v_room.max_players<>4 then
    raise exception 'Hikâye Zinciri tam dört aktif oyuncuyla oynanır.';
  end if;

  select user_id into v_player_id from public.word_chain_room_players
  where room_id=p_room_id and position=v_room.current_turn_position and is_active=true;
  if v_player_id is distinct from auth.uid() then raise exception 'Şu an başka bir yazarın sırası.'; end if;
  if v_room.turn_deadline_at is not null and now()>=v_room.turn_deadline_at then
    raise exception 'Süren doldu; sıra sonraki yazara geçti.';
  end if;

  v_text:=btrim(coalesce(p_text,''));
  v_word_count:=case when v_text='' then 0 else cardinality(regexp_split_to_array(v_text,'\s+')) end;
  if char_length(v_text)<40 or char_length(v_text)>2000 or v_word_count<8 or v_word_count>250 then
    raise exception 'Hikâye katkısı 8–250 kelime ve 40–2000 karakter arasında olmalı.';
  end if;

  v_turn_number:=(v_room.current_round-1)*v_count+v_room.current_turn_position;
  if exists(select 1 from public.word_chain_room_entries where room_id=p_room_id and turn_number=v_turn_number) then
    raise exception 'Bu tur için hikâye katkısı zaten gönderilmiş.';
  end if;

  v_slot:=v_room.current_slot+1;
  insert into public.word_chain_room_entries(room_id,slot_number,player_id,player_word_number,word,points,submitted_at,turn_number,word_index_in_turn)
  values(p_room_id,v_slot,auth.uid(),v_turn_number,v_text,0,now(),v_turn_number,1);

  v_next:=v_room.current_turn_position+1;
  v_round:=v_room.current_round;
  if v_next>v_count then v_next:=1; v_round:=v_round+1; end if;

  update public.word_chain_rooms
  set current_slot=v_slot,current_turn_position=v_next,current_round=v_round,turn_started_at=now(),
      turn_deadline_at=now()+make_interval(secs=>turn_duration_seconds),
      current_deadline_at=now()+make_interval(secs=>turn_duration_seconds),updated_at=now()
  where id=p_room_id;

  return jsonb_build_object('accepted',true,'slot',v_slot,'turn_number',v_turn_number,'next_position',v_next,'next_round',v_round);
end;
$function$;

create or replace function public.submit_word_chain_room_word(p_room_id uuid,p_word text)
returns jsonb language plpgsql security definer
set search_path to 'public','private'
as $function$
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

  select word into v_previous from public.word_chain_room_entries
  where room_id=p_room_id and word is not null order by slot_number desc limit 1;
  v_previous:=coalesce(v_previous,v_room.chain_seed_word);
  v_previous_normalized:=regexp_replace(private.normalize_word_chain_word(v_previous),'[^[:alpha:]]','','g');
  if left(v_normalized,1)<>right(v_previous_normalized,1) then
    raise exception using message='Kelimenin ilk harfi zincirin son harfi olan "'||right(v_previous_normalized,1)||'" olmalı.';
  end if;

  v_slot:=v_room.current_slot+1;
  v_turn_number:=(v_room.current_round-1)*v_count+v_room.current_turn_position;
  select count(*)::integer+1 into v_word_index from public.word_chain_room_entries
  where room_id=p_room_id and turn_number=v_turn_number;

  v_points:=v_room.points_per_word;
  insert into public.word_chain_room_entries(room_id,slot_number,player_id,player_word_number,word,points,submitted_at,turn_number,word_index_in_turn)
  values(p_room_id,v_slot,auth.uid(),v_word_index,v_word,v_points,now(),v_turn_number,v_word_index);
  update public.word_chain_room_players set score=score+v_points where room_id=p_room_id and user_id=auth.uid() and is_active=true;
  update public.word_chain_rooms set current_slot=v_slot,updated_at=now() where id=p_room_id;
  return jsonb_build_object('accepted',true,'points',v_points,'slot',v_slot,'word_index_in_turn',v_word_index);
end;
$function$;
