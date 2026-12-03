-- Separate leaving a waiting room from ending an active match.
create or replace function private.leave_hangman_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path=public,private
as $function$
declare
  v_room public.hangman_rooms%rowtype;
  v_next_moderator uuid;
begin
  if auth.uid() is null then
    raise exception 'Odadan ayrılmak için giriş yapmalısın.';
  end if;

  select * into v_room
  from public.hangman_rooms
  where id=p_room_id
  for update;

  if not found then
    raise exception 'Oyun odası bulunamadı.';
  end if;
  if v_room.status <> 'waiting' then
    raise exception 'Oyun başladıktan sonra odadan ayrılamazsın. Oyun ekranından çıkıp daha sonra geri dönebilirsin.';
  end if;
  if not exists (
    select 1 from public.hangman_room_players
    where room_id=p_room_id and user_id=auth.uid()
  ) then
    raise exception 'Bu odada oyuncu değilsin.';
  end if;

  delete from public.hangman_room_players
  where room_id=p_room_id and user_id=auth.uid();

  select user_id into v_next_moderator
  from public.hangman_room_players
  where room_id=p_room_id
  order by position
  limit 1;

  if v_next_moderator is null then
    delete from public.hangman_rooms where id=p_room_id;
    return;
  end if;

  update public.hangman_rooms
  set moderator_id=v_next_moderator
  where id=p_room_id and moderator_id=auth.uid();

  -- Move positions out of the unique range before compacting them.
  update public.hangman_room_players
  set position=position+1000
  where room_id=p_room_id;

  with ranked as (
    select user_id,row_number() over(order by position)::integer as next_position
    from public.hangman_room_players
    where room_id=p_room_id
  )
  update public.hangman_room_players p
  set position=ranked.next_position
  from ranked
  where p.room_id=p_room_id and p.user_id=ranked.user_id;
end;
$function$;

revoke all on function private.leave_hangman_room(uuid) from public,anon,authenticated;
grant execute on function private.leave_hangman_room(uuid) to authenticated;

create or replace function public.leave_hangman_room(p_room_id uuid)
returns void
language sql
security invoker
set search_path=public,private
as $function$
  select private.leave_hangman_room(p_room_id);
$function$;

revoke all on function public.leave_hangman_room(uuid) from public,anon;
grant execute on function public.leave_hangman_room(uuid) to authenticated;

-- Only the room moderator may terminate the shared game. Leaving the screen is
-- a client-side navigation action and must never finish a multiplayer match.
create or replace function private.end_hangman_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path=public,private
as $function$
declare
  v_room public.hangman_rooms%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Oyunu bitirmek için giriş yapmalısın.';
  end if;

  select * into v_room
  from public.hangman_rooms
  where id=p_room_id
  for update;

  if not found then
    raise exception 'Oyun odası bulunamadı.';
  end if;
  if v_room.moderator_id is distinct from auth.uid() then
    raise exception 'Oyunu yalnızca oda kurucusu bitirebilir.';
  end if;

  update public.hangman_rooms
  set status='finished',
      finished_at=coalesce(finished_at,now()),
      round_reveal_until=null,
      turn_started_at=null
  where id=p_room_id
    and status in ('waiting','running');
end;
$function$;

revoke all on function private.end_hangman_room(uuid) from public,anon,authenticated;
grant execute on function private.end_hangman_room(uuid) to authenticated;
