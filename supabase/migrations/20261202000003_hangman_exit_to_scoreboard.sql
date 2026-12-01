-- Let any player end their current Hangman room and view the final scoreboard.
-- Keep the privileged implementation in the non-exposed private schema.
create or replace function private.end_hangman_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path=public,private
as $function$
begin
  if auth.uid() is null then
    raise exception 'Oyunu bitirmek için giriş yapmalısın.';
  end if;

  update public.hangman_rooms
  set status='finished',
      finished_at=coalesce(finished_at,now()),
      round_reveal_until=null
  where id=p_room_id
    and status in ('waiting','running')
    and exists (
      select 1
      from public.hangman_room_players p
      where p.room_id=p_room_id
        and p.user_id=auth.uid()
    );

  if found then
    return;
  end if;

  -- Idempotent for a player who refreshes or presses exit after the room ended.
  if exists (
    select 1
    from public.hangman_rooms r
    join public.hangman_room_players p on p.room_id=r.id
    where r.id=p_room_id
      and r.status='finished'
      and p.user_id=auth.uid()
  ) then
    return;
  end if;

  raise exception 'Bu oyuna katılımın yok veya oyun sona ermiş.';
end;
$function$;

revoke all on function private.end_hangman_room(uuid) from public,anon,authenticated;
grant execute on function private.end_hangman_room(uuid) to authenticated;

-- Public RPC is invoker-only and delegates to the private, membership-checked function.
create or replace function public.end_hangman_room(p_room_id uuid)
returns void
language sql
security invoker
set search_path=public,private
as $function$
  select private.end_hangman_room(p_room_id);
$function$;

revoke all on function public.end_hangman_room(uuid) from public,anon;
grant execute on function public.end_hangman_room(uuid) to authenticated;
