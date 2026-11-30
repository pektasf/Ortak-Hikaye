-- Live word-chain configuration and server-managed turn state.
alter table public.stories
  add column if not exists required_phrase text not null default '';

alter table public.stories
  drop constraint if exists stories_required_phrase_length;
alter table public.stories
  add constraint stories_required_phrase_length check (char_length(required_phrase) <= 120);

create table if not exists public.word_chain_order (
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  position integer not null check (position > 0),
  created_at timestamptz not null default now(),
  primary key (story_id, user_id),
  unique (story_id, position)
);
create table if not exists public.word_chain_state (
  story_id uuid primary key references public.stories(id) on delete cascade,
  current_position integer not null default 1 check (current_position > 0),
  turn_number bigint not null default 1 check (turn_number > 0),
  started_at timestamptz,
  deadline_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.word_chain_order enable row level security;
alter table public.word_chain_state enable row level security;

drop policy if exists "Members read word chain order" on public.word_chain_order;
create policy "Members read word chain order" on public.word_chain_order
  for select to authenticated using (private.is_story_member(story_id));
drop policy if exists "Members read word chain state" on public.word_chain_state;
create policy "Members read word chain state" on public.word_chain_state
  for select to authenticated using (private.is_story_member(story_id));

grant select on public.word_chain_order, public.word_chain_state to authenticated;

create or replace function private.initialize_word_chain_story()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  insert into public.word_chain_order(story_id,user_id,position)
  values(new.id,new.owner_id,1)
  on conflict (story_id,user_id) do nothing;
  insert into public.word_chain_state(story_id,current_position,turn_number)
  values(new.id,1,1)
  on conflict (story_id) do nothing;
  return new;
end;
$$;

drop trigger if exists initialize_word_chain_story on public.stories;
create trigger initialize_word_chain_story
after insert on public.stories
for each row execute function private.initialize_word_chain_story();

create or replace function public.set_word_chain_order(p_story_id uuid, p_user_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare v_count integer; v_distinct integer; v_member_count integer; v_user uuid; v_pos integer := 0;
begin
  if auth.uid() is null or not private.is_story_owner(p_story_id) then
    raise exception 'Yazar sırasını yalnızca eserin sahibi düzenleyebilir.';
  end if;
  if p_user_ids is null or cardinality(p_user_ids) < 1 then
    raise exception 'En az bir yazar sırası belirlenmeli.';
  end if;
  select count(*), count(distinct x) into v_count,v_distinct
  from unnest(p_user_ids) x;
  select count(*) into v_member_count from public.story_members where story_id=p_story_id;
  if v_count <> v_distinct or v_count <> v_member_count
     or exists(select 1 from unnest(p_user_ids) x where not exists(
       select 1 from public.story_members sm where sm.story_id=p_story_id and sm.user_id=x
     )) then
    raise exception 'Sıra, eserin tüm katılımcılarını birer kez içermeli.';
  end if;
  delete from public.word_chain_order where story_id=p_story_id;
  foreach v_user in array p_user_ids loop
    v_pos := v_pos + 1;
    insert into public.word_chain_order(story_id,user_id,position)
    values(p_story_id,v_user,v_pos);
  end loop;
  update public.word_chain_state
  set current_position=1,turn_number=1,started_at=null,deadline_at=null,updated_at=now()
  where story_id=p_story_id;
end;
$$;
revoke all on function public.set_word_chain_order(uuid,uuid[]) from public, anon;
grant execute on function public.set_word_chain_order(uuid,uuid[]) to authenticated;

create or replace function private.advance_expired_word_chain_turn(p_story_id uuid)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare v_state public.word_chain_state%rowtype; v_count integer; v_duration integer;
begin
  select * into v_state from public.word_chain_state where story_id=p_story_id for update;
  if not found or v_state.deadline_at is null or v_state.deadline_at > now() then return; end if;
  select count(*) into v_count from public.word_chain_order where story_id=p_story_id;
  select turn_duration_seconds into v_duration from public.stories where id=p_story_id;
  if v_count < 1 then raise exception 'Kelime zinciri için yazar sırası tanımlanmamış.'; end if;
  update public.word_chain_state
  set current_position=(v_state.current_position % v_count)+1,
      turn_number=v_state.turn_number+1,
      started_at=now(),
      deadline_at=now()+make_interval(secs=>v_duration),
      updated_at=now()
  where story_id=p_story_id;
end;
$$;

create or replace function public.get_word_chain_status(p_story_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare v_state public.word_chain_state%rowtype; v_user uuid; v_name text;
begin
  if auth.uid() is null or not private.is_story_member(p_story_id) then
    raise exception 'Bu esere erişimin yok.';
  end if;
  perform private.advance_expired_word_chain_turn(p_story_id);
  select * into v_state from public.word_chain_state where story_id=p_story_id;
  select user_id into v_user from public.word_chain_order
    where story_id=p_story_id and position=v_state.current_position;
  select display_name into v_name from public.profiles where id=v_user;
  return jsonb_build_object(
    'turn_number',v_state.turn_number,'current_position',v_state.current_position,
    'current_user_id',v_user,'current_display_name',coalesce(v_name,'Yazar'),
    'started_at',v_state.started_at,'deadline_at',v_state.deadline_at
  );
end;
$$;
revoke all on function public.get_word_chain_status(uuid) from public, anon;
grant execute on function public.get_word_chain_status(uuid) to authenticated;
