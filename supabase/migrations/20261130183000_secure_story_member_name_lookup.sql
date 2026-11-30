create or replace function public.get_story_member_names(p_story_id uuid)
returns table(user_id uuid, role text, display_name text)
language plpgsql security definer set search_path=public,private as $$
begin
 if auth.uid() is null or not private.is_story_member(p_story_id) then raise exception 'Bu esere erişimin yok.'; end if;
 return query
 select sm.user_id,sm.role,coalesce(p.display_name,'Yazar')
 from public.story_members sm join public.profiles p on p.id=sm.user_id
 where sm.story_id=p_story_id order by sm.joined_at,sm.user_id;
end; $$;
revoke all on function public.get_story_member_names(uuid) from public,anon;
grant execute on function public.get_story_member_names(uuid) to authenticated;
