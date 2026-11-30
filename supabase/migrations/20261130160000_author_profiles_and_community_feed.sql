-- Optional author identity media, social links and a lightweight community stream.
alter table public.profiles
  add column if not exists cover_url text,
  add column if not exists social_links jsonb not null default '{}'::jsonb;

create table if not exists public.author_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists author_posts_created_at_idx on public.author_posts(created_at desc);
create index if not exists author_posts_author_created_idx on public.author_posts(author_id,created_at desc);

create table if not exists public.author_post_likes (
  post_id uuid not null references public.author_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(post_id,user_id)
);
alter table public.author_posts enable row level security;
alter table public.author_post_likes enable row level security;

drop policy if exists "authenticated read author posts" on public.author_posts;
create policy "authenticated read author posts" on public.author_posts for select to authenticated using (true);
drop policy if exists "authors create own posts" on public.author_posts;
create policy "authors create own posts" on public.author_posts for insert to authenticated with check (author_id=(select auth.uid()));
drop policy if exists "authors update own posts" on public.author_posts;
create policy "authors update own posts" on public.author_posts for update to authenticated using (author_id=(select auth.uid())) with check (author_id=(select auth.uid()));
drop policy if exists "authors delete own posts" on public.author_posts;
create policy "authors delete own posts" on public.author_posts for delete to authenticated using (author_id=(select auth.uid()));
drop policy if exists "authenticated read post likes" on public.author_post_likes;
create policy "authenticated read post likes" on public.author_post_likes for select to authenticated using (true);
drop policy if exists "users like posts as themselves" on public.author_post_likes;
create policy "users like posts as themselves" on public.author_post_likes for insert to authenticated with check (user_id=(select auth.uid()));
drop policy if exists "users remove own post likes" on public.author_post_likes;
create policy "users remove own post likes" on public.author_post_likes for delete to authenticated using (user_id=(select auth.uid()));
grant select,insert,update,delete on public.author_posts to authenticated;
grant select,insert,delete on public.author_post_likes to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('author-media','author-media',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "Public author media read" on storage.objects;
create policy "Public author media read" on storage.objects for select using(bucket_id='author-media');
drop policy if exists "Users upload own author media" on storage.objects;
create policy "Users upload own author media" on storage.objects for insert to authenticated with check(bucket_id='author-media' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "Users update own author media" on storage.objects;
create policy "Users update own author media" on storage.objects for update to authenticated using(bucket_id='author-media' and (storage.foldername(name))[1]=(select auth.uid())::text) with check(bucket_id='author-media' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "Users delete own author media" on storage.objects;
create policy "Users delete own author media" on storage.objects for delete to authenticated using(bucket_id='author-media' and (storage.foldername(name))[1]=(select auth.uid())::text);

drop function if exists public.update_author_profile(text,text);
create or replace function public.update_author_profile(
 p_display_name text,p_bio text default '',p_avatar_url text default null,
 p_cover_url text default null,p_social_links jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path=public
as $function$
declare v_profile public.profiles%rowtype;
begin
 if auth.uid() is null then raise exception 'Önce giriş yapmalısın.'; end if;
 if p_display_name is null or char_length(btrim(p_display_name)) not between 2 and 40 then raise exception 'Görünen ad 2-40 karakter arasında olmalı.'; end if;
 if char_length(coalesce(p_bio,''))>500 then raise exception 'Hakkımda alanı en fazla 500 karakter olabilir.'; end if;
 if p_avatar_url is not null and p_avatar_url !~ '^https?://' then raise exception 'Profil fotoğrafı bağlantısı geçersiz.'; end if;
 if p_cover_url is not null and p_cover_url !~ '^https?://' then raise exception 'Kapak görseli bağlantısı geçersiz.'; end if;
 update public.profiles set display_name=btrim(p_display_name),bio=coalesce(btrim(p_bio),''),
  avatar_url=p_avatar_url,cover_url=p_cover_url,social_links=coalesce(p_social_links,'{}'::jsonb)
 where id=auth.uid() returning * into v_profile;
 if not found then raise exception 'Profil kaydı bulunamadı.'; end if;
 return jsonb_build_object('id',v_profile.id,'display_name',v_profile.display_name,'bio',v_profile.bio,
  'avatar_url',v_profile.avatar_url,'cover_url',v_profile.cover_url,'social_links',v_profile.social_links);
end $function$;

create or replace function public.get_author_profile(p_user_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path=public,private
as $function$
declare v_user_id uuid:=coalesce(p_user_id,auth.uid()); v_profile public.profiles%rowtype;
begin
 if auth.uid() is null or v_user_id is null then raise exception 'Profil görüntülemek için giriş yapmalısın.'; end if;
 select * into v_profile from public.profiles where id=v_user_id;
 if not found then raise exception 'Yazar profili bulunamadı.'; end if;
 return jsonb_build_object(
  'id',v_profile.id,'display_name',v_profile.display_name,'bio',coalesce(v_profile.bio,''),
  'avatar_url',v_profile.avatar_url,'cover_url',v_profile.cover_url,'social_links',coalesce(v_profile.social_links,'{}'::jsonb),
  'member_since',v_profile.created_at,
  'is_following',exists(select 1 from public.author_follows f where f.follower_id=auth.uid() and f.followed_id=v_user_id),
  'followers_count',(select count(*) from public.author_follows f where f.followed_id=v_user_id),
  'following_count',(select count(*) from public.author_follows f where f.follower_id=v_user_id),
  'stats',jsonb_build_object(
   'stories_created',(select count(*) from public.stories s where s.owner_id=v_user_id),
   'stories_joined',(select count(*) from public.story_members sm where sm.user_id=v_user_id and sm.role='writer'),
   'chapters_written',(select count(*) from public.chapters c where c.created_by=v_user_id),
   'paragraphs_written',(select count(*) from public.chapter_blocks b where b.author_id=v_user_id),
   'words_authored_current',(select coalesce(sum(case when btrim(b.content)='' then 0 else cardinality(regexp_split_to_array(btrim(b.content),'\\s+')) end),0) from public.chapter_blocks b where b.author_id=v_user_id),
   'paragraphs_last_edited',(select count(*) from public.chapter_blocks b where b.updated_by=v_user_id and b.author_id is distinct from v_user_id),
   'writers_invited',(select count(*) from public.story_members sm where sm.invited_by=v_user_id and sm.role='writer'),
   'invite_links_created',(select count(*) from public.story_invites si where si.created_by=v_user_id),
   'chapter_edits',(select count(*) from public.chapter_revisions cr where cr.editor_id=v_user_id),
   'sentences_highlighted',(select count(*) from public.chapter_sentence_highlights h where h.author_id=v_user_id)
  )
 );
end $function$;

create or replace function public.get_author_feed(p_author_id uuid default null,p_limit integer default 30)
returns table(id uuid,author_id uuid,body text,created_at timestamptz,author_name text,avatar_url text,likes_count bigint,is_liked boolean)
language sql stable security definer set search_path=public
as $function$
 select p.id,p.author_id,p.body,p.created_at,pr.display_name,pr.avatar_url,
  (select count(*) from public.author_post_likes l where l.post_id=p.id),
  exists(select 1 from public.author_post_likes l where l.post_id=p.id and l.user_id=auth.uid())
 from public.author_posts p join public.profiles pr on pr.id=p.author_id
 where auth.uid() is not null and (p_author_id is null or p.author_id=p_author_id)
 order by p.created_at desc limit greatest(1,least(coalesce(p_limit,30),100));
$function$;

revoke all on function public.get_author_feed(uuid,integer) from public,anon;
revoke all on function public.get_author_profile(uuid) from public,anon;
revoke all on function public.update_author_profile(text,text,text,text,jsonb) from public,anon;
grant execute on function public.get_author_feed(uuid,integer) to authenticated;
grant execute on function public.get_author_profile(uuid) to authenticated;
grant execute on function public.update_author_profile(text,text,text,text,jsonb) to authenticated;

notify pgrst, 'reload schema';
