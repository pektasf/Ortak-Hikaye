-- Comments on community posts. Existing posts and likes remain untouched.
create table if not exists public.author_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.author_posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists author_post_comments_post_created_idx on public.author_post_comments(post_id, created_at asc);
create index if not exists author_post_comments_author_idx on public.author_post_comments(author_id);
alter table public.author_post_comments enable row level security;

drop policy if exists "authenticated read post comments" on public.author_post_comments;
create policy "authenticated read post comments" on public.author_post_comments for select to authenticated using (true);
drop policy if exists "users create comments as themselves" on public.author_post_comments;
create policy "users create comments as themselves" on public.author_post_comments for insert to authenticated with check (author_id = (select auth.uid()));
drop policy if exists "users delete own post comments" on public.author_post_comments;
create policy "users delete own post comments" on public.author_post_comments for delete to authenticated using (author_id = (select auth.uid()));
grant select, insert, delete on public.author_post_comments to authenticated;

create or replace function public.get_author_post_comments(p_post_id uuid)
returns table(id uuid, post_id uuid, author_id uuid, body text, created_at timestamptz, author_name text, avatar_url text)
language plpgsql stable security definer set search_path = public
as $function$
begin
  if auth.uid() is null then raise exception 'Yorumları görüntülemek için giriş yapmalısın.'; end if;
  if not exists (select 1 from public.author_posts p where p.id = p_post_id) then raise exception 'Paylaşım bulunamadı.'; end if;
  return query
    select c.id, c.post_id, c.author_id, c.body, c.created_at, coalesce(pr.display_name, 'Yazar'), pr.avatar_url
    from public.author_post_comments c join public.profiles pr on pr.id = c.author_id
    where c.post_id = p_post_id order by c.created_at asc limit 100;
end;
$function$;
revoke all on function public.get_author_post_comments(uuid) from public, anon;
grant execute on function public.get_author_post_comments(uuid) to authenticated;
notify pgrst, 'reload schema';