-- Avoid writing a realtime poll signal while a poll is being removed
-- through cascading deletion of its parent post.
create or replace function public.notify_author_poll_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_poll_id uuid;
begin
  if tg_op = 'DELETE' then
    v_poll_id := old.poll_id;
  else
    v_poll_id := new.poll_id;
  end if;

  -- Votes are also deleted when their poll/post is deleted. At that point
  -- the referenced poll may already be gone, so no realtime signal is needed.
  if not exists (
    select 1
    from public.author_polls
    where id = v_poll_id
  ) then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  insert into public.author_poll_updates(poll_id, updated_at)
  values (v_poll_id, clock_timestamp())
  on conflict (poll_id) do update
    set updated_at = excluded.updated_at;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
