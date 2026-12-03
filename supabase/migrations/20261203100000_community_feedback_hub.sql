-- Community feedback hub: proposals, voting and owner moderation.
create table if not exists public.feedback_ideas (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('feature','bug','design','community','other')),
  title text not null check (char_length(btrim(title)) between 5 and 120),
  description text not null check (char_length(btrim(description)) between 20 and 2000),
  status text not null default 'new' check (status in ('new','under_review','planned','in_progress','completed','declined')),
  admin_response text not null default '' check (char_length(admin_response) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists feedback_ideas_status_created_idx
  on public.feedback_ideas (status, created_at desc);
create index if not exists feedback_ideas_author_created_idx
  on public.feedback_ideas (author_id, created_at desc);

create table if not exists public.feedback_idea_votes (
  idea_id uuid not null references public.feedback_ideas(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (idea_id, user_id)
);
create index if not exists feedback_idea_votes_user_idx
  on public.feedback_idea_votes (user_id, created_at desc);

alter table public.feedback_ideas enable row level security;
alter table public.feedback_idea_votes enable row level security;

grant select, insert, update, delete on public.feedback_ideas to authenticated;
grant select, insert, delete on public.feedback_idea_votes to authenticated;

create policy "authenticated users read feedback ideas"
  on public.feedback_ideas for select to authenticated using (true);
create policy "active users submit feedback ideas"
  on public.feedback_ideas for insert to authenticated
  with check (author_id = (select auth.uid()) and not private.is_user_restricted((select auth.uid())));
create policy "authors delete own new feedback ideas"
  on public.feedback_ideas for delete to authenticated
  using (author_id = (select auth.uid()) and status = 'new');
create policy "owners moderate feedback ideas"
  on public.feedback_ideas for update to authenticated
  using (private.is_owner())
  with check (private.is_owner());

create policy "authenticated users read feedback votes"
  on public.feedback_idea_votes for select to authenticated using (true);
create policy "active users vote as themselves"
  on public.feedback_idea_votes for insert to authenticated
  with check (user_id = (select auth.uid()) and not private.is_user_restricted((select auth.uid())));
create policy "users remove own feedback votes"
  on public.feedback_idea_votes for delete to authenticated
  using (user_id = (select auth.uid()));

comment on table public.feedback_ideas is 'Topluluk önerileri, hata bildirimleri ve yönetici değerlendirmeleri.';
comment on table public.feedback_idea_votes is 'Kullanıcıların önerilere verdiği destek oyları.';
