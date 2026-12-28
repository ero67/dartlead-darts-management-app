# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev              # Dev server at localhost:5173
npm run build            # Production build (Vite)
npm run lint             # ESLint
npm test                 # Unit tests and scripts/check-*.mjs (node --test)
npm run preview          # Preview production build

# E2E Tests (Cypress) - requires dev server running
npm run test:e2e         # All tests headless
npm run test:e2e:open    # Cypress interactive UI
npm run test:e2e:headed  # Tests with visible browser

# Single test file
npx cypress run --spec "cypress/e2e/<test-file>.cy.js"

# Android app (Capacitor wrapper of the same build) - see docs/ANDROID.md
npm run android:sync     # build + copy dist into android/
npm run android:open     # open in Android Studio
npm run android:assets   # regenerate launcher icons/splash (gitignored binaries)

# Release the Android app (CI builds only on v* tags, never on pushes to main)
npm version patch        # or minor/major: bumps package.json, commits, tags vX.Y.Z
git push && git push --tags
```

The web app deploys to Vercel on every push to `main`. The Android APK/AAB is
built by `.github/workflows/android.yml` only when a `v*` tag is pushed; the tag
must equal the `package.json` version (versionCode = MAJOR*10000 + MINOR*100 + PATCH).
Installed apps keep talking to the live database, so don't drop columns or RPCs
the last tagged app still uses.

Every pull request runs lint, `npm test`, the build and the assistant tests on GitHub
(`.github/workflows/checks.yml`, no secrets, no database). Cypress is not part of it.

Crashes on people's devices are reported to `crash_reports` (`src/services/crashReportService.js`)
and shown to admins in the admin panel, tab Crashes. Nothing is sent from the dev server.

Anonymous daily usage totals go to `usage_counts` (`src/services/usageService.js`): devices
through `usageService.listen()`, features through `usageService.track(event)`. Admins see
them in the admin panel, tab Analytics, and nothing is sent from the dev server. A new event
goes in `track_usage` (or it is silently ignored) and the feature list in `get_usage_stats`,
both by a new migration, and in `FEATURES` in `src/components/AdminAnalytics.jsx`.

**Every pull request adds a release note.** Before opening a PR, add what changed for
users to `src/data/releaseNotes.js` (Slovak and English, under `everyone` or
`managers`) and commit it in the same PR. Users see it once in the "What's new" popup
on the dashboard, and always on `/news`. Write it for users, not developers. One note
per day: if the top note already has that date, add the items to it. Only a PR with
nothing a user could notice (refactoring, tests, docs) goes without; say so in the PR.

## Architecture

React 19 SPA with Supabase (PostgreSQL + Auth) backend, built with Vite, deployed on Vercel.

### State Management

Six React Context providers (nested in App.jsx), no Redux:

- **TournamentContext** — useReducer-based CRUD, match lifecycle, standings. Syncs to localStorage.
- **LeagueContext** — useReducer-based league CRUD, member/leaderboard management.
- **LiveMatchContext** — tracks which device/board is running which match (uses Maps).
- **AuthContext** — wraps Supabase Auth (email/password + Google OAuth). Roles (`admin`/`manager`) stored in `user_metadata.role`.
- **AdminContext** — exposes `isAdmin`, `isManager`, `canCreateTournaments` from auth metadata.
- **LanguageContext** — Slovak/English with `t('key.path')` lookup, falls back to English. Persists to localStorage.
- **ThemeContext** — dark/light mode toggle, persists to localStorage.

### Services Layer

`src/services/tournamentService.js` and `leagueService.js` contain all Supabase queries and business logic (standings calculation, playoff bracket management, match scoring). Components call services through context dispatch actions.

### Key Business Logic

- **Standings**: customizable sort order (matches won → leg difference → average → head-to-head). Average = totalScore / totalDarts * 3 (cumulative across matches).
- **Playoffs**: manual player assignment to bracket, automatic winner advancement through rounds. Bracket stored as JSONB in `tournaments.playoffs`.
- **Match Interface**: full dart scoring UI with undo support, leg tracking, bust detection. Match state persisted to localStorage for crash recovery.
- **Tournament flow**: Creation → Registration → Group Stage (round-robin) → Playoffs → Completed.

### Database

Supabase with JSONB columns for complex nested data (`group_settings`, `playoff_settings`, `playoffs`). Snake_case DB columns mapped to camelCase in app. Key tables: `tournaments`, `players`, `tournament_players`, `groups`, `group_players`, `matches`, `match_player_stats`, `legs`, `dart_throws`.

### Routing

React Router v7 with session-based persistence — tournament/match IDs stored in `sessionStorage` to survive refreshes. Route guards check admin/manager roles for creation and management pages.

### Localization

All user-facing strings go through `t()` from `useLanguage()`. Translations live in `src/locales/en.json` and `src/locales/sk.json`. Both files must be updated together.

### Styling

Tailwind v4 + shadcn/ui (New York style, zinc, green primary). The only stylesheet is `src/tailwind.css` (tokens, base layer); primitives live in `src/components/ui/`, app-level building blocks (StatusBadge, EmptyState, StatTile, LoadingState) in `src/components/shared/`. Dark mode is the `.dark-mode` class on `<html>` (the `dark:` variant is bound to it). Only the TV display forces dark via a nested `dark-mode` root; scoring and practice screens follow the theme. Sidebar becomes a drawer below 1024px. After `npx shadcn@latest add X`, fix the generated `from "cn"` imports to `@/lib/utils` and remove the stray `cn` package it installs.

## Code Conventions

See `AGENTS.md` for full details. Key points:

- Named exports only (no default exports)
- Import order: React → external libs → contexts → components → services → CSS
- Components: PascalCase `.jsx` | Services: camelCase `.js`
- Event handlers prefixed with `handle`, booleans with `is`/`has`/`can`
- Supabase calls use async/await with try/catch, check `error` on response
- Cypress tests use `cy.login()` custom command and i18n-aware selectors (`/english|slovenský/i`)

## Environment

Requires `.env.local` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
Optional `VITE_PUBLIC_APP_URL` (public website address) — required for the
Android build, where outgoing links must not use the shell's local origin.
Optional `VITE_DEMO_TOURNAMENT_ID` shows the demo tournament buttons on the
landing page (see `docs/DEMO_LEAGUE.md`); without it they are hidden.
Optional `VITE_ASSISTANT_URL` (the `assistant/` chat API, e.g. `http://localhost:8000`
from `uv run serve`) shows the assistant chat to signed-in users; without it it is hidden.
