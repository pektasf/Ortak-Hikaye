-- Story writing modes: additive metadata foundation.
-- Existing stories remain collaborative by default; no existing content is rewritten.
alter table public.stories
  add column if not exists writing_mode text not null default 'collaborative',
  add column if not exists mode_settings jsonb not null default '{}'::jsonb;

alter table public.stories
  drop constraint if exists stories_writing_mode_check;
alter table public.stories
  add constraint stories_writing_mode_check
  check (writing_mode in ('collaborative','parallel','word_chain'));

alter table public.stories
  drop constraint if exists stories_mode_settings_object_check;
alter table public.stories
  add constraint stories_mode_settings_object_check
  check (jsonb_typeof(mode_settings) = 'object');

comment on column public.stories.writing_mode is
  'collaborative: shared story chapters; parallel: private per-author drafts; word_chain: ordered word-limited turns.';
comment on column public.stories.mode_settings is
  'Mode-specific settings, validated by server-side writing workflows.';
