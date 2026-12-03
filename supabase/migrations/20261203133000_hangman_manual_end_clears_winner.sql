-- A manually terminated Hangman room is not a completed competition.
-- Clear any stale winner so the client cannot display a false champion.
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
      winner_id=null,
      round_reveal_until=null,
      turn_started_at=null
  where id=p_room_id
    and status in ('waiting','running');
end;
$function$;

revoke all on function private.end_hangman_room(uuid) from public,anon,authenticated;
grant execute on function private.end_hangman_room(uuid) to authenticated;

comment on function private.end_hangman_room(uuid) is
  'Moderator-only manual termination. Clears winner_id because an interrupted match has no declared winner.';
