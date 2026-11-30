create or replace function public.set_word_chain_order(p_story_id uuid,p_user_ids uuid[])
returns void language plpgsql security definer set search_path=public,private as $$
declare v_count integer; v_distinct integer; v_member_count integer; v_user uuid; v_pos integer:=0; v_old uuid[];
begin
 if auth.uid() is null or not private.is_story_owner(p_story_id) then raise exception 'Yazar sırasını yalnızca eserin sahibi düzenleyebilir.'; end if;
 if p_user_ids is null or cardinality(p_user_ids)<1 then raise exception 'En az bir yazar sırası belirlenmeli.'; end if;
 select count(*),count(distinct x) into v_count,v_distinct from unnest(p_user_ids) x;
 select count(*) into v_member_count from public.story_members where story_id=p_story_id;
 if v_count<>v_distinct or v_count<>v_member_count or exists(
  select 1 from unnest(p_user_ids) x where not exists(
   select 1 from public.story_members sm where sm.story_id=p_story_id and sm.user_id=x
  )
 ) then raise exception 'Sıra, eserin tüm katılımcılarını birer kez içermeli.'; end if;
 select coalesce(array_agg(user_id order by position),array[]::uuid[]) into v_old
 from public.word_chain_order where story_id=p_story_id;
 if v_old=p_user_ids then return; end if;
 delete from public.word_chain_order where story_id=p_story_id;
 foreach v_user in array p_user_ids loop
  v_pos:=v_pos+1;
  insert into public.word_chain_order(story_id,user_id,position) values(p_story_id,v_user,v_pos);
 end loop;
 update public.word_chain_state set current_position=1,turn_number=1,started_at=null,deadline_at=null,updated_at=now()
 where story_id=p_story_id;
end; $$;
