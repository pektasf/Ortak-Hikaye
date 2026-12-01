create table if not exists public.author_blogs (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null unique references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 100),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 80),
  description text not null default '' check (char_length(description) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint author_blogs_id_author_id_unique unique (id, author_id)
);

create table if not exists public.author_blog_posts (
  id uuid primary key default gen_random_uuid(),
  blog_id uuid not null references public.author_blogs(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 100),
  excerpt text not null default '' check (char_length(excerpt) <= 400),
  content text not null default '' check (char_length(content) <= 50000),
  status text not null default 'draft' check (status in ('draft','published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (blog_id, slug),
  constraint author_blog_posts_author_matches_blog
    foreign key (blog_id, author_id)
    references public.author_blogs(id, author_id)
    on delete cascade
);

create index if not exists author_blog_posts_publication_idx
  on public.author_blog_posts(status, published_at desc);
create index if not exists author_blog_posts_author_idx
  on public.author_blog_posts(author_id, updated_at desc);

alter table public.author_blogs enable row level security;
alter table public.author_blog_posts enable row level security;

grant select, insert, update, delete on public.author_blogs to authenticated;
grant select, insert, update, delete on public.author_blog_posts to authenticated;

create policy "Authors can view blogs"
  on public.author_blogs for select to authenticated using (true);
create policy "Authors can create their blog"
  on public.author_blogs for insert to authenticated
  with check ((select auth.uid()) = author_id and not private.is_user_restricted((select auth.uid())));
create policy "Authors can update their blog"
  on public.author_blogs for update to authenticated
  using ((select auth.uid()) = author_id and not private.is_user_restricted((select auth.uid())))
  with check ((select auth.uid()) = author_id and not private.is_user_restricted((select auth.uid())));
create policy "Authors can delete their blog"
  on public.author_blogs for delete to authenticated
  using ((select auth.uid()) = author_id);

create policy "Published articles and own drafts are visible"
  on public.author_blog_posts for select to authenticated
  using (status = 'published' or (select auth.uid()) = author_id);
create policy "Authors can create articles in their own blog"
  on public.author_blog_posts for insert to authenticated
  with check (
    (select auth.uid()) = author_id
    and exists (
      select 1 from public.author_blogs b
      where b.id = blog_id and b.author_id = (select auth.uid())
    )
    and not private.is_user_restricted((select auth.uid()))
  );
create policy "Authors can update their own articles"
  on public.author_blog_posts for update to authenticated
  using ((select auth.uid()) = author_id and not private.is_user_restricted((select auth.uid())))
  with check (
    (select auth.uid()) = author_id
    and exists (
      select 1 from public.author_blogs b
      where b.id = blog_id and b.author_id = (select auth.uid())
    )
    and not private.is_user_restricted((select auth.uid()))
  );
create policy "Authors can delete their own articles"
  on public.author_blog_posts for delete to authenticated
  using ((select auth.uid()) = author_id);
