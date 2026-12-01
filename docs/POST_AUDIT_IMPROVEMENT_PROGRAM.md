# Ortak Roman — Post-Audit Improvement Program

**Baseline date:** 2026-12-01  
**Baseline branch:** `main`  
**Baseline commit:** `1bbec04b4c8ab130bf2c131c53ffbe47a3832f0d`  
**Supabase project:** `dkqfmzttrrdndytjjhcb` (EU West, PostgreSQL 17.12)

## Program objective

Turn Ortak Roman into a reliable, accessible, responsive, maintainable collaborative writing and reading platform. Work is divided by specialist discipline. Each discipline is represented by a role with a 10+ year experience standard; this describes the required review depth, not a claim that named human contractors are assigned.

## Specialist roles

1. **Principal software architect** — technical direction, boundaries, integration and sequencing.
2. **Senior React/front-end engineer** — component architecture, state and rendering.
3. **Senior UI/UX designer** — interaction design, typography, accessibility and responsive layouts.
4. **Senior navigation engineer** — URL model, browser history, deep links and restoration.
5. **Senior CSS/motion engineer** — cascade, design tokens, responsive behavior and animation.
6. **Senior backend engineer** — business rules, RPC contracts and realtime behavior.
7. **Senior PostgreSQL/Supabase engineer** — schema, migrations, query plans and integrity.
8. **Senior application-security engineer** — RLS, grants, SECURITY DEFINER, auth and abuse boundaries.
9. **Senior QA/automation engineer** — unit, integration, browser E2E and regression suites.
10. **Senior game-systems engineer** — reusable room lifecycle, turn and score architecture.

## Phased delivery

### Phase 0 — Baseline verification (completed)

- Verify current main, recent commits, open PRs and existing branches.
- Inventory the React app, styles, dependencies, tests and deployment workflow.
- Re-check Supabase project status, migrations, tables and current advisor findings.
- Record known behavior and risks before changing implementation.

**Exit criteria:** a dated baseline and a no-duplicate-work decision for the next phase.

### Phase 1 — Navigation and application architecture

Owners: principal architect, React engineer, navigation engineer, QA.

- Introduce stable routes for home/library, stories, chapters, reader, profiles, community, games and administration.
- Integrate browser Back/Forward, reload restoration and direct deep links.
- Preserve invite and authentication callback behavior.
- Keep game exit/scoreboard flows distinct from browser history.
- Decompose the monolithic app incrementally, without a high-risk rewrite.
- Add navigation and restoration tests before changing behavior.

**Exit criteria:** direct links, refresh, Back/Forward, invite callbacks and existing game room links pass automated tests.

### Phase 2 — Design system and interaction quality

Owners: UI/UX designer, CSS/motion engineer, React engineer, QA.

- Establish shared color, typography, spacing, sizing, elevation and responsive tokens.
- Standardize buttons, cards, forms, panels, dialogs and feedback states.
- Resolve stylesheet order and legacy cascade conflicts.
- Improve keyboard focus, accessible dialogs, mobile layouts and reduced-motion behavior.
- Validate reader and writer screens at mobile, tablet and desktop sizes.

**Exit criteria:** consistent component states, keyboard accessibility, reduced-motion support and responsive visual checks.

### Phase 3 — Reading, writing and collaboration

Owners: React engineer, backend engineer, QA.

- Verify autosave, draft recovery and writing-lock lifecycle.
- Verify paragraph-level author attribution and sentence highlights.
- Verify reader position, measured pagination and book metadata.
- Test two or more authors editing the same story/chapter.
- Preserve existing text, revisions and permissions.

**Exit criteria:** multi-user, reload, save/recovery, attribution and reader-position tests pass.

### Phase 4 — Security, data integrity and performance

Owners: Supabase/PostgreSQL engineer, application-security engineer, backend engineer, QA.

- Review all relevant RLS policies and grants.
- Review every exposed SECURITY DEFINER RPC for identity, membership, role checks, safe search_path and data disclosure.
- Verify private-schema access boundaries.
- Evaluate unindexed foreign keys and unused indexes against actual workloads.
- Reduce duplicate polling and expensive query/render paths.
- Add privacy-conscious error reporting and safe operational logs.

**Exit criteria:** authorization tests and advisor review are complete; each production migration is reviewed, tested and explicitly approved before application.

### Phase 5 — Reusable game core

Owners: game-systems engineer, backend engineer, PostgreSQL/Supabase engineer, QA.

- Define shared room lifecycle, membership, presence, turns, actions, scoring, history and reconnection contracts.
- Keep each game's rules isolated.
- Prefer server-authoritative state and Supabase Realtime where it fits.
- Replace duplicate polling only after reconnect/fallback behavior is tested.
- Add new game engines only when a demonstrated requirement justifies the dependency.

**Exit criteria:** existing games remain functional and a new game can use the shared contracts without copying room infrastructure.

## Working protocol

For every work package:

1. Inspect the current main commit, open PRs, branches and relevant files first.
2. Confirm the defect still exists; do not re-implement an already merged or active change.
3. Write a narrow implementation plan and identify compatibility risks.
4. Work on a dedicated branch; do not commit experimental changes directly to main.
5. Add or update tests alongside the implementation.
6. Run available tests and production build; report browser tests honestly when no browser runner is available.
7. Review the diff for unintended changes, security regressions and duplicate code.
8. Open a PR with scope, validation results, risks and screenshots when visual output changes.
9. Merge/deploy only after checks pass and production-impacting changes are approved.

No destructive database changes, broad RLS changes, service-role exposure or production migrations are permitted without explicit review and approval.

## Phase 0 baseline findings

### GitHub

- Repository: `pektasf/Ortak-Hikaye`; default branch: `main`.
- Latest main commit at audit time: `1bbec04b4c8ab130bf2c131c53ffbe47a3832f0d`.
- PR #87 (Hangman responsive gameplay and exit-to-scoreboard) is merged.
- Open PRs include #83 (live games hub), #76 (book PDF), #75 (game moderation/exit), #73 (invite-code visibility), #62 and #56 (overlapping book-settings changes), #54/#51 (moderation), #53 (author blogs/navigation), #50 (reader/workspace restoration), #47 (writing-session exit), and #26 (story modes).
- Existing branch `ui/navigation-responsive-refresh` is 2 commits ahead and 66 behind main; it does not implement browser routing/history. It is not a safe base for current navigation work.
- `src/features/book/App.jsx`: about 194,990 bytes / 2,602 lines. It contains navigation, auth, writing, reading, community, administration and game integration.
- `src/styles/global.css`: about 96,887 bytes / 1,339 lines, with repeated legacy selectors.
- `package.json` currently has React/Vite and Node's built-in test runner; no React Router, Playwright or Cypress dependency is declared.
- `App.jsx` has no `history.pushState` or `popstate` integration. It stores the active view in localStorage. It contains 12 `window.confirm()` calls.
- `stability-fixes.css` says it must be last in the stylesheet order, but App.jsx imports it before several later stylesheets.
- The deployment workflow runs unit tests and a production build on pushes to main. A successful build is not a substitute for browser E2E testing.

### Supabase

- Project is `ACTIVE_HEALTHY`; PostgreSQL 17.12; 64 migrations are recorded.
- Current advisors report 27 anonymous-access-policy findings, 48 authenticated-callable SECURITY DEFINER functions, 13 RLS-enabled tables without policies, 18 unindexed foreign keys and 6 unused indexes.
- Leaked-password protection is disabled.
- Three private tables have RLS disabled: `private.hangman_dictionary`, `private.hangman_room_secrets` and `private.hangman_room_round_history`.
- A read-only privilege check found `anon` has no USAGE on schema `private`; `authenticated` has USAGE, but neither `anon` nor `authenticated` has direct SELECT privilege on those three tables. Therefore the advisor's broad exposure wording is not confirmed as direct table access in the current grants. RPC functions that access these tables still require code-level authorization review. Do not blindly enable RLS without designing compatible policies and testing function behavior.
- No production schema or data was changed during Phase 0.

## Phase 1 sequencing notes

- PR #50 overlaps with reader/workspace restoration; review its code and tests before implementing restoration again.
- PR #53 contains navigation-related changes bundled with author-blog functionality; inspect its route/navigation changes before touching shared navigation.
- The existing navigation-refresh branch is stale and does not supply browser-history behavior.
- First implementation should be a narrow navigation foundation plus tests, not a full rewrite of `App.jsx`.
