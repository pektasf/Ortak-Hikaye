create or replace function private.advance_expired_word_chain_turn(p_story_id uuid)
returns void language plpgsql security definer set search_path=public,private as $$
declare v_state public.word_chain_state%rowtype; v_count integer; v_duration integer;
begin
 select * into v_state from public.word_chain_state where story_id=p_story_id for update;
 if not found or v_state.deadline_at is null or v_state.deadline_at>now() then return; end if;
 select count(*) into v_count from public.word_chain_order where story_id=p_story_id;
 select turn_duration_seconds into v_duration from public.stories where id=p_story_id;
 if v_count<1 then raise exception 'Kelime zinciri için yazar sırası tanımlanmamış.'; end if;
 delete from public.chapter_writing_locks l using public.chapters c
 where c.id=l.chapter_id and c.story_id=p_story_id;
 update public.word_chain_state set current_position=(v_state.current_position%v_count)+1,
  turn_number=v_state.turn_number+1,started_at=null,deadline_at=null,updated_at=now()
 where story_id=p_story_id;
end; $$;

create or replace function public.renew_chapter_writing_lock(p_chapter_id uuid)
returns boolean language plpgsql security definer set search_path=public,private as $$
declare v_story_id uuid; v_story public.stories%rowtype; v_state public.word_chain_state%rowtype; v_turn_user uuid;
begin
 select story_id into v_story_id from public.chapters where id=p_chapter_id;
 if v_story_id is null then return false; end if;
 select * into v_story from public.stories where id=v_story_id;
 if v_story.writing_mode='word_chain' then
  perform private.advance_expired_word_chain_turn(v_story_id);
  select * into v_state from public.word_chain_state where story_id=v_story_id;
  select user_id into v_turn_user from public.word_chain_order where story_id=v_story_id and position=v_state.current_position;
  if v_turn_user is distinct from auth.uid() then
   delete from public.chapter_writing_locks where chapter_id=p_chapter_id and user_id=auth.uid();
   return false;
  end if;
 end if;
 update public.chapter_writing_locks set expires_at=now()+interval '35 seconds',updated_at=now()
 where chapter_id=p_chapter_id and user_id=auth.uid() and expires_at>now();
 return found;
end; $$;

create or replace function public.acquire_chapter_writing_lock(p_chapter_id uuid)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare v_user uuid; v_name text; v_expiry timestamptz; v_story_id uuid; v_story public.stories%rowtype;
 v_state public.word_chain_state%rowtype; v_turn_user uuid;
begin
 select story_id into v_story_id from public.chapters where id=p_chapter_id;
 if auth.uid() is null or v_story_id is null or not private.is_story_member(v_story_id) then
  raise exception 'Bu bölüme yazma erişimin yok.';
 end if;
 select * into v_story from public.stories where id=v_story_id;
 if v_story.writing_mode='word_chain' then
  perform private.advance_expired_word_chain_turn(v_story_id);
  select * into v_state from public.word_chain_state where story_id=v_story_id for update;
  select user_id into v_turn_user from public.word_chain_order where story_id=v_story_id and position=v_state.current_position;
  if v_turn_user is distinct from auth.uid() then
   select display_name into v_name from public.profiles where id=v_turn_user;
   return jsonb_build_object('acquired',false,'user_id',v_turn_user,'display_name',coalesce(v_name,'Sıradaki yazar'),'expires_at',v_state.deadline_at);
  end if;
  if v_state.deadline_at is null then
   update public.word_chain_state set started_at=now(),
    deadline_at=now()+make_interval(secs=>v_story.turn_duration_seconds),updated_at=now()
   where story_id=v_story_id;
  end if;
 end if;
 insert into public.chapter_writing_locks(chapter_id,user_id,expires_at,updated_at)
 values(p_chapter_id,auth.uid(),now()+interval '35 seconds',now())
 on conflict(chapter_id) do update set user_id=excluded.user_id,expires_at=excluded.expires_at,updated_at=now()
 where public.chapter_writing_locks.expires_at<now() or public.chapter_writing_locks.user_id=auth.uid()
 returning user_id,expires_at into v_user,v_expiry;
 if v_user is null then
  select l.user_id,p.display_name,l.expires_at into v_user,v_name,v_expiry
  from public.chapter_writing_locks l join public.profiles p on p.id=l.user_id
  where l.chapter_id=p_chapter_id;
  return jsonb_build_object('acquired',false,'user_id',v_user,'display_name',coalesce(v_name,'Bir yazar'),'expires_at',v_expiry);
 end if;
 select display_name into v_name from public.profiles where id=v_user;
 return jsonb_build_object('acquired',true,'user_id',v_user,'display_name',coalesce(v_name,'Yazar'),'expires_at',v_expiry);
end; $$;
