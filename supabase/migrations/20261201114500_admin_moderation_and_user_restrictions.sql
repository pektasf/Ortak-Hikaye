create table if not exists public.user_restrictions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  expires_at timestamptz,
  reason text not null default '',
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_restrictions_reason_length check (char_length(reason) <= 500)
);

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles(id) on delete restrict,
  action text not null,
  target_user_id uuid,
  target_content_id uuid,
  reason text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint admin_audit_log_action_length check (char_length(action) between 1 and 80),
  constraint admin_audit_log_reason_length check (char_length(reason) <= 500)
);

create index if not exists user_restrictions_expires_at_idx on public.user_restrictions(expires_at);
create index if not exists admin_audit_log_created_at_idx on public.admin_audit_log(created_at desc);
create index if not exists admin_audit_log_target_user_idx on public.admin_audit_log(target_user_id, created_at desc);

alter table public.user_restrictions enable row level security;
alter table public.admin_audit_log enable row level security;

drop policy if exists "owners read user restrictions" on public.user_restrictions;
create policy "owners read user restrictions" on public.user_restrictions
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'owner' and p.access_granted)
);

drop policy if exists "owners read admin audit log" on public.admin_audit_log;
create policy "owners read admin audit log" on public.admin_audit_log
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'owner' and p.access_granted)
);

revoke all on public.user_restrictions, public.admin_audit_log from anon, authenticated;
grant select on public.user_restrictions, public.admin_audit_log to authenticated;

create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select auth.uid() is not null and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'owner' and p.access_granted
  );
$$;

create or replace function private.is_user_restricted(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select p_user_id is not null and exists (
    select 1 from public.user_restrictions r
    where r.user_id = p_user_id
      and (r.expires_at is null or r.expires_at > now())
  );
$$;

create or replace function private.is_story_member(p_story_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select auth.uid() is not null
    and not private.is_user_restricted(auth.uid())
    and exists (
      select 1 from public.story_members sm
      where sm.story_id = p_story_id and sm.user_id = auth.uid()
    );
$$;

revoke all on function private.is_owner() from public, anon;
revoke all on function private.is_user_restricted(uuid) from public, anon;
grant execute on function private.is_owner(), private.is_user_restricted(uuid) to authenticated;

create or replace function public.admin_list_users()
returns table (
  id uuid,
  email text,
  is_anonymous boolean,
  display_name text,
  role text,
  access_granted boolean,
  created_at timestamptz,
  restriction_expires_at timestamptz,
  restriction_reason text,
  is_restricted boolean,
  stories_count bigint,
  posts_count bigint
)
language plpgsql
stable
security definer
set search_path = public, private, auth
as $$
begin
  if not private.is_owner() then
    raise exception 'Bu işlem için yönetici yetkisi gerekli.';
  end if;

  return query
  select p.id, u.email::text, coalesce(u.is_anonymous, false),
    p.display_name, p.role, p.access_granted, p.created_at,
    r.expires_at, r.reason,
    (r.user_id is not null and (r.expires_at is null or r.expires_at > now())),
    (select count(*) from public.stories s where s.owner_id = p.id),
    (select count(*) from public.author_posts ap where ap.author_id = p.id)
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.user_restrictions r on r.user_id = p.id
  order by p.created_at desc;
end;
$$;

revoke all on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;
