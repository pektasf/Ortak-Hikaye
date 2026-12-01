create or replace function private.can_create_story()
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select auth.uid() is not null
    and not private.is_user_restricted(auth.uid())
    and (
      exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='owner')
      or exists(select 1 from public.story_members sm where sm.user_id=auth.uid())
    );
$$;

drop policy if exists "users follow as themselves" on public.author_follows;
create policy "users follow as themselves" on public.author_follows
for insert to authenticated
with check (follower_id = (select auth.uid()) and followed_id <> (select auth.uid()) and not private.is_user_restricted((select auth.uid())));

drop policy if exists "authors create own posts" on public.author_posts;
create policy "authors create own posts" on public.author_posts
for insert to authenticated
with check (author_id = (select auth.uid()) and not private.is_user_restricted((select auth.uid())));

drop policy if exists "authors update own posts" on public.author_posts;
create policy "authors update own posts" on public.author_posts
for update to authenticated
using (author_id = (select auth.uid()) and not private.is_user_restricted((select auth.uid())))
with check (author_id = (select auth.uid()) and not private.is_user_restricted((select auth.uid())));

drop policy if exists "users create comments as themselves" on public.author_post_comments;
create policy "users create comments as themselves" on public.author_post_comments
for insert to authenticated
with check (author_id = (select auth.uid()) and not private.is_user_restricted((select auth.uid())));

drop policy if exists "users like posts as themselves" on public.author_post_likes;
create policy "users like posts as themselves" on public.author_post_likes
for insert to authenticated
with check (user_id = (select auth.uid()) and not private.is_user_restricted((select auth.uid())));

drop policy if exists "authors attach media to own posts" on public.author_post_media;
create policy "authors attach media to own posts" on public.author_post_media
for insert to authenticated
with check (
  author_id = (select auth.uid())
  and not private.is_user_restricted((select auth.uid()))
  and exists(select 1 from public.author_posts p where p.id=author_post_media.post_id and p.author_id=(select auth.uid()))
);

drop policy if exists "authors create polls for own posts" on public.author_polls;
create policy "authors create polls for own posts" on public.author_polls
for insert to authenticated
with check (
  not private.is_user_restricted((select auth.uid()))
  and exists(select 1 from public.author_posts p where p.id=author_polls.post_id and p.author_id=(select auth.uid()))
);

drop policy if exists "authors create options for own polls" on public.author_poll_options;
create policy "authors create options for own polls" on public.author_poll_options
for insert to authenticated
with check (
  not private.is_user_restricted((select auth.uid()))
  and exists(
    select 1 from public.author_polls q
    join public.author_posts p on p.id=q.post_id
    where q.id=author_poll_options.poll_id and p.author_id=(select auth.uid())
  )
);

drop policy if exists "Story members can highlight sentences as themselves" on public.chapter_sentence_highlights;
create policy "Story members can highlight sentences as themselves" on public.chapter_sentence_highlights
for insert to authenticated
with check (
  author_id=(select auth.uid())
  and not private.is_user_restricted((select auth.uid()))
  and exists(
    select 1 from public.chapters c
    join public.story_members sm on sm.story_id=c.story_id
    where c.id=chapter_sentence_highlights.chapter_id
      and sm.user_id=(select auth.uid())
  )
  and exists(
    select 1 from public.chapter_blocks b
    where b.id=chapter_sentence_highlights.block_id
      and b.chapter_id=chapter_sentence_highlights.chapter_id
      and char_length(b.content)>=chapter_sentence_highlights.end_offset
      and substring(b.content from (chapter_sentence_highlights.start_offset+1) for (chapter_sentence_highlights.end_offset-chapter_sentence_highlights.start_offset))=chapter_sentence_highlights.sentence_text
  )
);

create or replace function public.set_author_poll_votes(p_poll_id uuid, p_option_ids uuid[])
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
  if private.is_user_restricted(v_uid) then
    raise exception 'Hesabın kısıtlandığı için ankete katılamazsın.';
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

create or replace function public.redeem_story_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public, private, extensions
as $$
declare
  v_invite public.story_invites%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Davetle katılmak için önce oturum oluşturmalısın.';
  end if;
  if private.is_user_restricted(auth.uid()) then
    raise exception 'Hesabın kısıtlandığı için yeni hikâyelere katılamazsın.';
  end if;
  if p_token is null or length(p_token)<32 or length(p_token)>128 then
    raise exception 'Hikâye daveti geçersiz veya süresi dolmuş.';
  end if;
  select * into v_invite from public.story_invites
  where token_hash=digest(convert_to(p_token,'UTF8'),'sha256') for update;
  if not found or v_invite.revoked_at is not null or v_invite.expires_at<=now()
    or (v_invite.max_uses is not null and v_invite.uses_count>=v_invite.max_uses) then
    raise exception 'Hikâye daveti geçersiz, iptal edilmiş veya süresi dolmuş.';
  end if;
  if not exists(select 1 from public.profiles p where p.id=auth.uid()) then
    raise exception 'Kullanıcı profili henüz hazır değil. Biraz sonra tekrar dene.';
  end if;
  insert into public.story_members(story_id,user_id,role,invited_by)
  values(v_invite.story_id,auth.uid(),'writer',v_invite.created_by)
  on conflict(story_id,user_id) do nothing;
  if not exists(select 1 from public.story_members sm where sm.story_id=v_invite.story_id and sm.user_id=auth.uid()) then
    raise exception 'Hikâyeye katılım doğrulanamadı.';
  end if;
  update public.story_invites set uses_count=uses_count+1 where token_hash=v_invite.token_hash;
  return v_invite.story_id;
end;
$$;
