create or replace function public.search_author_profiles(p_query text default '',p_limit integer default 30)
returns table(id uuid,display_name text,bio text,avatar_url text,followers_count bigint,following_count bigint,is_following boolean)
language sql
stable
security definer
set search_path to 'public','private'
as $function$
  select p.id,p.display_name,coalesce(p.bio,''),p.avatar_url,
    (select count(*) from public.author_follows f where f.followed_id=p.id),
    (select count(*) from public.author_follows f where f.follower_id=p.id),
    exists(select 1 from public.author_follows f where f.follower_id=auth.uid() and f.followed_id=p.id)
  from public.profiles p
  join auth.users u on u.id=p.id and coalesce(u.is_anonymous,false)=false
  where auth.uid() is not null and p.id<>auth.uid()
    and (btrim(coalesce(p_query,''))='' or p.display_name ilike '%'||btrim(p_query)||'%' or p.bio ilike '%'||btrim(p_query)||'%')
  order by (select count(*) from public.author_follows f where f.followed_id=p.id) desc,p.created_at desc
  limit greatest(1,least(coalesce(p_limit,30),60));
$function$;
