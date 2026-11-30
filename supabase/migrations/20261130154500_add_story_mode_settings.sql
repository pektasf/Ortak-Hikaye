-- Persist structured settings for each writing mode.
alter table public.stories
  add column if not exists mode_settings jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';
