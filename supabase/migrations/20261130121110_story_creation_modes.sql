-- Additive story-writing mode configuration.
-- Existing stories remain collaborative by default; no content or membership is changed.
alter table public.stories
  add column if not exists writing_mode text not null default 'collaborative',
  add column if not exists secondary_theme text not null default '',
  add column if not exists words_per_turn integer not null default 50,
  add column if not exists turn_duration_seconds integer not null default 300,
  add column if not exists parallel_reveal_policy text not null default 'after_all_submitted';

alter table public.stories drop constraint if exists stories_writing_mode_check;
alter table public.stories add constraint stories_writing_mode_check
  check (writing_mode in ('collaborative','parallel','word_chain'));

alter table public.stories drop constraint if exists stories_words_per_turn_check;
alter table public.stories add constraint stories_words_per_turn_check
  check (words_per_turn between 1 and 500);

alter table public.stories drop constraint if exists stories_turn_duration_seconds_check;
alter table public.stories add constraint stories_turn_duration_seconds_check
  check (turn_duration_seconds between 30 and 3600);

alter table public.stories drop constraint if exists stories_parallel_reveal_policy_check;
alter table public.stories add constraint stories_parallel_reveal_policy_check
  check (parallel_reveal_policy in ('after_all_submitted','owner_manual'));

comment on column public.stories.writing_mode is 'Hikayenin yazım biçimi: collaborative, parallel veya word_chain.';
comment on column public.stories.secondary_theme is 'Paralel yazım modunda isteğe bağlı ikinci ortak tema.';
comment on column public.stories.words_per_turn is 'Kelime zinciri modunda her yazarın tur başına yazacağı kelime hedefi.';
comment on column public.stories.turn_duration_seconds is 'Kelime zinciri modunda tur süresi saniye cinsinden.';
comment on column public.stories.parallel_reveal_policy is 'Paralel yazımda katılımcı hikayelerinin ne zaman görünür olacağı.';
