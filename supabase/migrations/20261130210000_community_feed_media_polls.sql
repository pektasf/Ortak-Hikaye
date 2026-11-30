-- Rich community posts: photos, polls and attributed quotes.
alter table public.author_posts
  add column if not exists post_type text not null default 'text',
  add column if not exists quote_title text,
  add column if not exists quote_author text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'author_posts_post_type_check') then
    alter table public.author_posts
      add constraint author_posts_post_type_check
      check (post_type in ('text','photo','poll','quote'));
  end if;
end $$;

create table if not exists public.author_post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.author_posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null unique,
  public_url text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists author_post_media_post_order_idx
  on public.author_post_media(post_id, sort_order, created_at);

alter table public.author_post_media enable row level security;
drop policy if exists "authenticated read author post media" on public.author_post_media;
create policy "authenticated read author post media"
  on public.author_post_media for select to authenticated using (true);
drop policy if exists "authors attach media to own posts" on public.author_post_media;
create policy "authors attach media to own posts"
  on public.author_post_media for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.author_posts p
      where p.id = post_id and p.author_id = (select auth.uid())
    )
  );
drop policy if exists "authors remove media from own posts" on public.author_post_media;
create policy "authors remove media from own posts"
  on public.author_post_media for delete to authenticated
  using (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.author_posts p
      where p.id = post_id and p.author_id = (select auth.uid())
    )
  );
grant select, insert, delete on public.author_post_media to authenticated;

create table if not exists public.author_polls (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null unique references public.author_posts(id) on delete cascade,
  question text not null check (char_length(trim(question)) between 1 and 240),
  allow_multiple boolean not null default false,
  ends_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.author_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.author_polls(id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 100),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists author_poll_options_order_idx
  on public.author_poll_options(poll_id, sort_order, created_at);

create table if not exists public.author_poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.author_polls(id) on delete cascade,
  option_id uuid not null references public.author_poll_options(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint author_poll_votes_unique_option unique(poll_id, user_id, option_id)
);
create index if not exists author_poll_votes_poll_option_idx
  on public.author_poll_votes(poll_id, option_id);
create index if not exists author_poll_votes_user_idx
  on public.author_poll_votes(poll_id, user_id);

alter table public.author_polls enable row level security;
alter table public.author_poll_options enable row level security;
alter table public.author_poll_votes enable row level security;

drop policy if exists "authenticated read author polls" on public.author_polls;
create policy "authenticated read author polls"
  on public.author_polls for select to authenticated using (true);
drop policy if exists "authors create polls for own posts" on public.author_polls;
create policy "authors create polls for own posts"
  on public.author_polls for insert to authenticated
  with check (exists (
    select 1 from public.author_posts p
    where p.id = post_id and p.author_id = (select auth.uid())
  ));
drop policy if exists "authenticated read author poll options" on public.author_poll_options;
create policy "authenticated read author poll options"
  on public.author_poll_options for select to authenticated using (true);
drop policy if exists "authors create options for own polls" on public.author_poll_options;
create policy "authors create options for own polls"
  on public.author_poll_options for insert to authenticated
  with check (exists (
    select 1 from public.author_polls q
    join public.author_posts p on p.id = q.post_id
    where q.id = poll_id and p.author_id = (select auth.uid())
  ));
drop policy if exists "authenticated read author poll votes" on public.author_poll_votes;
create policy "authenticated read author poll votes"
  on public.author_poll_votes for select to authenticated using (true);

grant select, insert on public.author_polls to authenticated;
grant select, insert on public.author_poll_options to authenticated;
grant select on public.author_poll_votes to authenticated;

create or replace function public.set_author_poll_votes(
  p_poll_id uuid,
  p_option_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_poll public.author_polls%rowtype;
  v_uid uuid := auth.uid();
  v_count integer;
  v_valid_count integer;
begin
  if v_uid is null then
    raise exception 'Giriş yapmalısın.';
  end if;

  select * into v_poll
  from public.author_polls
  where id = p_poll_id
  for update;

  if not found then
    raise exception 'Anket bulunamadı.';
  end if;
  if v_poll.ends_at is not null and v_poll.ends_at <= now() then
    raise exception 'Bu anketin süresi dolmuş.';
  end if;

  v_count := coalesce(cardinality(p_option_ids), 0);
  if v_count < 1 or v_count > 8 then
    raise exception '1–8 seçenek işaretlemelisin.';
  end if;
  if not v_poll.allow_multiple and v_count <> 1 then
    raise exception 'Bu ankette yalnızca bir seçenek seçebilirsin.';
  end if;

  select count(distinct selected_id) into v_valid_count
  from unnest(p_option_ids) as selected(selected_id)
  join public.author_poll_options o on o.id = selected.selected_id
  where o.poll_id = p_poll_id;
  if v_valid_count <> v_count then
    raise exception 'Seçeneklerden biri bu ankete ait değil veya tekrar edilmiş.';
  end if;

  delete from public.author_poll_votes
  where poll_id = p_poll_id and user_id = v_uid;

  insert into public.author_poll_votes(poll_id, option_id, user_id)
  select p_poll_id, selected_id, v_uid
  from unnest(p_option_ids) as selected(selected_id);
end;
$$;
revoke all on function public.set_author_poll_votes(uuid, uuid[]) from public, anon;
grant execute on function public.set_author_poll_votes(uuid, uuid[]) to authenticated;

create or replace function public.get_rich_author_feed(
  p_author_id uuid default null,
  p_limit integer default 30
)
returns table (
  id uuid,
  author_id uuid,
  body text,
  created_at timestamptz,
  author_name text,
  avatar_url text,
  likes_count bigint,
  is_liked boolean,
  post_type text,
  quote_title text,
  quote_author text,
  media jsonb,
  poll jsonb
)
language sql
stable
security definer
set search_path = public
as $function$
  select
    p.id,
    p.author_id,
    p.body,
    p.created_at,
    pr.display_name,
    pr.avatar_url,
    (select count(*) from public.author_post_likes l where l.post_id = p.id),
    exists(select 1 from public.author_post_likes l where l.post_id = p.id and l.user_id = auth.uid()),
    p.post_type,
    p.quote_title,
    p.quote_author,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'storage_path', m.storage_path,
        'public_url', m.public_url,
        'sort_order', m.sort_order
      ) order by m.sort_order, m.created_at)
      from public.author_post_media m
      where m.post_id = p.id
    ), '[]'::jsonb),
    (
      select jsonb_build_object(
        'id', q.id,
        'question', q.question,
        'allow_multiple', q.allow_multiple,
        'ends_at', q.ends_at,
        'is_closed', (q.ends_at is not null and q.ends_at <= now()),
        'total_votes', (select count(distinct v.user_id) from public.author_poll_votes v where v.poll_id = q.id),
        'has_voted', exists(select 1 from public.author_poll_votes v where v.poll_id = q.id and v.user_id = auth.uid()),
        'my_option_ids', coalesce((
          select jsonb_agg(v.option_id)
          from public.author_poll_votes v
          where v.poll_id = q.id and v.user_id = auth.uid()
        ), '[]'::jsonb),
        'options', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', o.id,
            'label', o.label,
            'votes', (select count(*) from public.author_poll_votes v where v.option_id = o.id)
          ) order by o.sort_order, o.created_at)
          from public.author_poll_options o
          where o.poll_id = q.id
        ), '[]'::jsonb)
      )
      from public.author_polls q
      where q.post_id = p.id
    )
  from public.author_posts p
  join public.profiles pr on pr.id = p.author_id
  where auth.uid() is not null
    and (p_author_id is null or p.author_id = p_author_id)
  order by p.created_at desc
  limit greatest(1, least(coalesce(p_limit, 30), 100));
$function$;

revoke all on function public.get_rich_author_feed(uuid, integer) from public, anon;
grant execute on function public.get_rich_author_feed(uuid, integer) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-media', 'post-media', true, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public community post media read" on storage.objects;
create policy "Public community post media read"
  on storage.objects for select to public
  using (bucket_id = 'post-media');
drop policy if exists "Users upload own community post media" on storage.objects;
create policy "Users upload own community post media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'post-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Users delete own community post media" on storage.objects;
create policy "Users delete own community post media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'post-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

notify pgrst, 'reload schema';
