create or replace function public.join_word_chain_room(p_invite_code text)
returns uuid language plpgsql security definer set search_path=public,private as $join$
declare v_room public.word_chain_rooms%rowtype; v_position integer; v_max_players integer;
begin
  if auth.uid() is null then raise exception 'Odaya katılmak için giriş yapmalısın.'; end if;
  select * into v_room from public.word_chain_rooms where invite_code=upper(btrim(p_invite_code)) for update;
  if not found then raise exception 'Davet kodu geçersiz.'; end if;
  if v_room.status <> 'waiting' then
    if exists(select 1 from public.word_chain_room_players where room_id=v_room.id and user_id=auth.uid()) then return v_room.id; end if;
    raise exception 'Bu oyun başlamış veya sona ermiş; yeni oyuncu katılamaz.';
  end if;
  if exists(select 1 from public.word_chain_room_players where room_id=v_room.id and user_id=auth.uid()) then return v_room.id; end if;
  v_max_players:=least(50,floor(v_room.total_duration_seconds*1000.0/(3000*v_room.words_per_player))::integer);
  select coalesce(max(position),0)+1 into v_position from public.word_chain_room_players where room_id=v_room.id;
  if v_position>v_max_players then
    raise exception 'Bu oyun süresi ve kelime sayısıyla en fazla % oyuncu katılabilir. Oyuncu başına kelime sayısını azaltın veya toplam süreyi artırın.',v_max_players;
  end if;
  insert into public.word_chain_room_players(room_id,user_id,position) values(v_room.id,auth.uid(),v_position);
  return v_room.id;
end;
$join$;
revoke all on function public.join_word_chain_room(text) from public,anon;
grant execute on function public.join_word_chain_room(text) to authenticated;