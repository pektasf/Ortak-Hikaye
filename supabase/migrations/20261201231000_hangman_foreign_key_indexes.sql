-- Add indexes for Hangman foreign keys identified by Supabase performance advisors.
create index if not exists hangman_rooms_moderator_id_idx
  on public.hangman_rooms(moderator_id);
create index if not exists hangman_rooms_winner_id_idx
  on public.hangman_rooms(winner_id);
create index if not exists hangman_room_players_user_id_idx
  on public.hangman_room_players(user_id);
create index if not exists hangman_room_guesses_player_id_idx
  on public.hangman_room_guesses(player_id);
