-- Broadcast only a poll-level change signal; individual voter choices remain private.
create table if not exists public.author_poll_updates (
  poll_id uuid primary key references public.author_polls(id) on delete cascade,
  updated_at timestamptz not null default now()
);

alter table public.author_poll_updates enable row level security;
drop policy if exists "authenticated read poll update signals" on public.author_poll_updates;
create policy "authenticated read poll update signals"
  on public.author_poll_updates for select to authenticated
  using (true);

revoke all on public.author_poll_updates from anon, public;
grant select on public.author_poll_updates to authenticated;

create or replace function public.notify_author_poll_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_poll_id uuid;
begin
  v_poll_id := coalesce(new.poll_id, old.poll_id);
  insert into public.author_poll_updates(poll_id, updated_at)
  values (v_poll_id, clock_timestamp())
  on conflict (poll_id) do update
    set updated_at = excluded.updated_at;
  return coalesce(new, old);
end;
$$;

revoke all on function public.notify_author_poll_update() from public, anon, authenticated;
drop trigger if exists author_poll_vote_realtime_update on public.author_poll_votes;
create trigger author_poll_vote_realtime_update
  after insert or delete on public.author_poll_votes
  for each row execute function public.notify_author_poll_update();

do $$
begin
  if not exists (
    select 1
    from pg_publication p
    join pg_publication_rel pr on pr.prpubid = p.oid
    join pg_class c on c.oid = pr.prrelid
    join pg_namespace n on n.oid = c.relnamespace
    where p.pubname = 'supabase_realtime'
      and n.nspname = 'public'
      and c.relname = 'author_poll_updates'
  ) then
    alter publication supabase_realtime add table public.author_poll_updates;
  end if;
end $$;
