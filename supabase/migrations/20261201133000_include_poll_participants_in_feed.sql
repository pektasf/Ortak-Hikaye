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
        ), '[]'::jsonb),
        'participants', coalesce((
          select jsonb_agg(jsonb_build_object(
            'user_id', participant.user_id,
            'display_name', coalesce(nullif(btrim(participant.display_name), ''), 'Yazar'),
            'avatar_url', participant.avatar_url
          ) order by participant.display_name nulls last, participant.user_id)
          from (
            select distinct v.user_id, voter.display_name, voter.avatar_url
            from public.author_poll_votes v
            join public.profiles voter on voter.id = v.user_id
            where v.poll_id = q.id
          ) participant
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

notify pgrst, 'reload schema';
