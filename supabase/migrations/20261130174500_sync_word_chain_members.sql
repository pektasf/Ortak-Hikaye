-- Keep newly invited participants in the live word-chain order.
create or replace function private.sync_word_chain_member()
returns trigger language plpgsql security definer set search_path=public,private as $$
declare v_mode text; v_position integer;
begin
 select writing_mode into v_mode from public.stories where id=new.story_id;
 if v_mode='word_chain' then
  select coalesce(max(position),0)+1 into v_position from public.word_chain_order where story_id=new.story_id;
  insert into public.word_chain_order(story_id,user_id,position)
  values(new.story_id,new.user_id,v_position)
  on conflict(story_id,user_id) do nothing;
 end if;
 return new;
end; $$;
drop trigger if exists sync_word_chain_member on public.story_members;
create trigger sync_word_chain_member after insert on public.story_members
for each row execute function private.sync_word_chain_member();
