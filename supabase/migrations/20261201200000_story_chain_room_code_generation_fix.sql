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
    v_code:=upper(substr(encode(extensions.gen_random_bytes(8),'hex'),1,6));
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