create table if not exists public.word_chain_room_invites (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.word_chain_rooms(id) on delete cascade,
  inviter_id uuid not null references auth.users(id) on delete cascade,
  invitee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined','expired')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (room_id, invitee_id),
  check (inviter_id <> invitee_id)
);
alter table public.word_chain_room_invites enable row level security;
revoke all on table public.word_chain_room_invites from anon, authenticated;

create or replace function public.send_word_chain_room_invite(p_room_id uuid, p_invitee_id uuid)
returns uuid language plpgsql security definer set search_path to 'public','private'
as $function$
declare v_room public.word_chain_rooms%rowtype; v_invite_id uuid; v_count integer;
begin
  if auth.uid() is null then raise exception 'Davet göndermek için giriş yapmalısın.'; end if;
  if p_invitee_id is null or p_invitee_id=auth.uid() then raise exception 'Kendine davet gönderemezsin.'; end if;
  select * into v_room from public.word_chain_rooms where id=p_room_id for update;
  if not found or v_room.moderator_id<>auth.uid() then raise exception 'Yalnızca oda moderatörü davet gönderebilir.'; end if;
  if v_room.status<>'waiting' then raise exception 'Oyuncu daveti yalnızca oyun başlamadan gönderilebilir.'; end if;
  if not exists(select 1 from public.profiles where id=p_invitee_id) then raise exception 'Bu yazar hesabı bulunamadı.'; end if;
  if exists(select 1 from public.word_chain_room_players where room_id=p_room_id and user_id=p_invitee_id) then raise exception 'Bu yazar zaten odada.'; end if;
  select count(*)::integer into v_count from public.word_chain_room_players where room_id=p_room_id;
  if v_count>=v_room.max_players then raise exception 'Oda dolu.'; end if;
  insert into public.word_chain_room_invites(room_id,inviter_id,invitee_id,status,created_at,responded_at)
  values(p_room_id,auth.uid(),p_invitee_id,'pending',now(),null)
  on conflict(room_id,invitee_id) do update set inviter_id=excluded.inviter_id,status='pending',created_at=now(),responded_at=null
  where public.word_chain_room_invites.status in ('declined','expired')
  returning id into v_invite_id;
  if v_invite_id is null then raise exception 'Bu yazara bu oda için zaten bekleyen veya kabul edilmiş bir davet gönderilmiş.'; end if;
  return v_invite_id;
end;
$function$;

create or replace function public.get_my_word_chain_room_invites()
returns jsonb language sql stable security definer set search_path to 'public','private'
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'invite_id',i.id,'room_id',r.id,'invite_code',r.invite_code,'title',r.title,
    'game_mode',r.game_mode,'inviter_name',coalesce(p.display_name,'Bir yazar'),'created_at',i.created_at
  ) order by i.created_at desc),'[]'::jsonb)
  from public.word_chain_room_invites i
  join public.word_chain_rooms r on r.id=i.room_id
  left join public.profiles p on p.id=i.inviter_id
  where i.invitee_id=auth.uid() and i.status='pending' and r.status='waiting';
$function$;

create or replace function public.respond_word_chain_room_invite(p_invite_id uuid,p_accept boolean)
returns uuid language plpgsql security definer set search_path to 'public','private'
as $function$
declare v_invite public.word_chain_room_invites%rowtype; v_code text;
begin
  if auth.uid() is null then raise exception 'Davet yanıtlamak için giriş yapmalısın.'; end if;
  select i.* into v_invite from public.word_chain_room_invites i where i.id=p_invite_id and i.invitee_id=auth.uid() for update;
  if not found or v_invite.status<>'pending' then raise exception 'Bu davet artık geçerli değil.'; end if;
  select invite_code into v_code from public.word_chain_rooms where id=v_invite.room_id and status='waiting';
  if not found then raise exception 'Oyun başlamış veya sona ermiş; bu davet artık kullanılamaz.'; end if;
  if p_accept then
    perform public.join_word_chain_room(v_code);
    update public.word_chain_room_invites set status='accepted',responded_at=now() where id=p_invite_id;
  else
    update public.word_chain_room_invites set status='declined',responded_at=now() where id=p_invite_id;
  end if;
  return v_invite.room_id;
end;
$function$;

create or replace function public.get_my_word_chain_room_history(p_limit integer default 20)
returns jsonb language sql stable security definer set search_path to 'public','private'
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'room_id',r.id,'title',r.title,'game_mode',r.game_mode,'finished_at',r.finished_at,
    'created_at',r.created_at,'my_score',mine.score,
    'my_contributions',(select count(*) from public.word_chain_room_entries e where e.room_id=r.id and e.player_id=auth.uid()),
    'my_words',(select coalesce(sum(cardinality(regexp_split_to_array(btrim(e.word),'[[:space:]]+'))),0) from public.word_chain_room_entries e where e.room_id=r.id and e.player_id=auth.uid() and e.word is not null),
    'player_count',(select count(*) from public.word_chain_room_players p where p.room_id=r.id),
    'entry_count',(select count(*) from public.word_chain_room_entries e where e.room_id=r.id),
    'winner_name',(select coalesce(pr.display_name,'Oyuncu') from public.word_chain_room_players wp
      join public.profiles pr on pr.id=wp.user_id where wp.room_id=r.id order by
      case when r.game_mode='story_chain' then (select count(*) from public.word_chain_room_entries se where se.room_id=r.id and se.player_id=wp.user_id) else wp.score end desc,
      wp.position asc limit 1)
  ) order by r.finished_at desc nulls last),'[]'::jsonb)
  from public.word_chain_rooms r
  join public.word_chain_room_players mine on mine.room_id=r.id and mine.user_id=auth.uid()
  where r.status='finished'
  limit greatest(1,least(coalesce(p_limit,20),50));
$function$;

revoke all on function public.send_word_chain_room_invite(uuid,uuid) from public, anon;
revoke all on function public.get_my_word_chain_room_invites() from public, anon;
revoke all on function public.respond_word_chain_room_invite(uuid,boolean) from public, anon;
revoke all on function public.get_my_word_chain_room_history(integer) from public, anon;
grant execute on function public.send_word_chain_room_invite(uuid,uuid) to authenticated;
grant execute on function public.get_my_word_chain_room_invites() to authenticated;
grant execute on function public.respond_word_chain_room_invite(uuid,boolean) to authenticated;
grant execute on function public.get_my_word_chain_room_history(integer) to authenticated;
