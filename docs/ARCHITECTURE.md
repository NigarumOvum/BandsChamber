# BandsChamber Studio — Architecture

## 1. Stack & runtime

- **Next.js 16** (App Router, React 19), TypeScript, Tailwind CSS v4
- **Auth**: **Better Auth 1.7** (`src/lib/auth.ts`, Kysely `LibsqlDialect`,
  handler at `src/app/api/auth/[...all]/route.ts`); email + password with a
  custom scrypt hash/verify so legacy `app_user` hashes keep working;
  server-side session lookup via `getSession`, 30-day cookie
  `better-auth.session_token`; email verification required; single-use
  verify/reset tokens enforced by the `app_email_token` ledger. Signing secret
  from `BETTER_AUTH_SECRET` (falls back to `AUTH_SECRET`, then a dev default);
  base URL from `APP_BASE_URL`/`NEXT_PUBLIC_APP_URL` or `BETTER_AUTH_URL`.
  Optional **Better Auth Infrastructure dashboard**: `dash()`
  (`@better-auth/infra` 0.4.x) is enabled only when `BETTER_AUTH_API_KEY` is
  set; it mounts admin endpoints under `/api/auth/dash/*`, each gated by a
  dashboard-signed JWT whose API-key hash must match.
- **Auth + app data**: single shared **Turso/libSQL** database
  (`MUSIC_TURSO_DATABASE_URL` / `MUSIC_TURSO_AUTH_TOKEN`);
  `next.config.ts` lists `@libsql/client`, `@libsql/kysely-libsql`, `kysely`,
  and `libsql` in `serverExternalPackages` so the native driver stays out of
  the webpack bundle
- **UI**: HeroUI components, Framer Motion, lucide-react icons, `sonner` toasts;
  **liquid glass** refraction layer via `@samasante/liquid-glass`
  (`src/components/ui/glass-surface.tsx` → `<GlassSurface>`, site-tuned optics)
  layered on top of the existing CSS glassmorphism utility classes
  (`.panel`, `.glass-pill`, `.glass-card-soft`, `.glass-shine`), which stay the
  cross-browser base/fallback (live-DOM bending is Chrome/Edge-only)
- **Audio**: raw Web Audio (synth voices, Karplus-Strong plucks, metronome,
  MIDI scheduler) + optional real-sample engine (`src/lib/music/sample-engine.ts`,
  files under `public/samples/`, CDN via `NEXT_PUBLIC_SAMPLE_BASE_URL`) +
  alphaTab score playback (`@coderline/alphatab`; worker/worklet assets are
  bundled, while versioned font and SoundFont files are copied into the ignored
  `public/alphatab/` by `scripts/copy-alphatab-assets.mjs` before dev/build and
  then served statically). Production Webpack output uses SHA-256 hashing to
  avoid WASM hash corruption during concurrent Next.js compiler runs on Vercel.
- **AI prompts**: local Ollama (`OLLAMA_BASE_URL`, default `llama3.1:8b`);
  both env vars are optional and not stored on Vercel (production falls back
  to the localhost defaults unless a remote server is configured)
- **Email**: Resend (`src/lib/email.ts`) with fallback-URL surfacing when paused
- **Observability**: Vercel Web Analytics (`@vercel/analytics` `<Analytics />`
  in the root layout on Vercel deployments) and Vercel Tracing (`@vercel/otel` in
  `src/instrumentation.ts`, service `bandschamber-studio`, production sampled
  at 10 %). Tracing needs no env vars or secrets.
- **PWA**: `@ducanh2912/next-pwa` (disabled in dev), manifest shortcuts,
  offline pill, install prompt in the footer (not the sticky navbar); GET
  requests under `/api/` are network-only, and the legacy API cache is cleared
  on logout and service-worker activation. Workbox is pinned to patched 7.4.x
  packages through npm overrides to keep its build-tool dependency tree secure.
- **SEO**: `/` and `/membership` have canonical metadata and are the only
  sitemap entries. Other routes are noindex by default, while `robots.txt`
  disallows API crawling. Set `NEXT_PUBLIC_SITE_URL` in production or use the
  configured app/Vercel URL.
- **Tests**: Vitest, pure music-theory/sample libs only (`*.test.ts`)

Next.js 16 uses `src/proxy.ts` for coarse public/private route handling; pages
and API handlers still enforce session, ownership, and admin rules directly.
Any new API route must gate private data and mutations (see §5).

## 2. Hubs & routes

| Route | What renders | Gate |
|---|---|---|
| `/` | Public, indexable Music Toolkit hub (Metronome & Tuner section first, Harmony/Theory Lab below, and Progressions section at the bottom, lazy `dynamic(ssr:false)`) | public |
| `/music-toolkit`, `/theory-lab`, `/progressions`, `/musician-helpers` | Redirect aliases to `/` | public |
| `/production-studio?tab=notation\|lyrics` (+ `song`) | Studio hub shell + song catalog + lyrics/notation modal; the Shared Production card groups band filters and New Band in its header, with song count/search/actions in its final row | login |
| `/daw` | Dedicated Audio DAW with Solo, band, and song project scopes | login |
| `/tab-studio`, `/lyrics-library`, `/song-studio` | Redirect aliases to `/production-studio?tab=…` | login |
| `/prompt-library` | Prompt templates + runner (full-width library, top-right Create Prompt modal editor, color-enriched details modal) | login |
| `/membership` | Public, indexable plan catalog; signed-in users can manage membership and payments | public catalog; account actions require login |
| `/account` | Profile and security; admin-only registered-user management | login |
| `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email` | Auth flows | logged-in users redirect to `/` |

## 3. Data model (one Turso DB, tables auto-created + `ensureColumn` migrations)

**Auth** (`src/lib/auth.ts`): Better Auth tables `user` (name/email,
`emailVerified`, `emailVerifiedAt`, `isAdmin`, `isActive`), `session` (30-day, `httpOnly`
cookie `better-auth.session_token`), `account` (credential provider; scrypt
`salt:hash` password), `verification` (Better Auth reset-token material); plus
app tables `app_email_token` (confirmation 24 h / reset 30 min, sha256,
single-use ledger because Better Auth tokens are signed JWTs), `app_page_access`
(`(user_id, page_key)`), `app_email_change` (pending new-email confirmations).
Legacy `app_user`/`app_session` rows are copied into `user`/`account` on cold
start (`migrateLegacyAuthData`, idempotent) and can also be migrated with
`npm run migrate:better-auth`; `scripts/add-user.mjs` and
`scripts/set-password.mjs` write the Better Auth tables directly.

**Music** (`src/lib/music/db.ts`): `songs` (+ `user_id`, `project_slug`, full
metadata), `song_sections` / `song_layers` (name/text/JSON per song),
`song_partitures` (instrument × slot × format; AlphaTab imports use
`alphatab-score-v1` with validated JSON/base64 file content and no schema
migration), `daw_projects` (one project per scope type/ID; Solo is user-scoped
and band/song scopes use their parent record IDs), `music_task_template`
(prompt templates), `projects` + `project_members` (owner/editor/viewer).
Song creation and project membership changes use libSQL write batches so
related parts or collaborators do not require one database round trip each.
Project listings scope member and song-count reads to the caller's visible
projects; indexes on `project_members.user_id` and `songs.project_slug`
support those lookups.

**Membership** (`src/lib/membership.ts`): `membership_plans` (seeded Free /
Pro $9.99 mo / Lifetime $149), `membership_subscriptions`
(pending/active/cancelled/expired/past_due), `membership_payments`
(created/captured/failed/refunded). Paid checkout stores validated buyer name,
receipt email, billing address, and optional marketing consent with the
purchase/subscription. Per-recipient email status columns are claimed before
delivery and finalized afterward; successful one-time captures and the first
monthly activation send buyer/admin purchase notices, while renewals do not.
Only billing/contact fields needed for receipts and future consent-based
marketing are retained; new flows do not store raw PayPal responses, and the
schema initializer clears legacy raw payloads.

## 4. Roles & access

- Music Toolkit routes and Membership plan/config reads are public. Production
  Studio, Prompt Library, and Account pages require a signed-in session.
  Membership state, selection, checkout, cancellation, and payment APIs remain
  authenticated and scoped to the current user.
- Prompt Library is reachable by any signed-in user, but its navbar link is
  shown only when the normalized email matches `b.pdrn.rdz@gmail.com`.
  Production Studio is shown to every signed-in user.
- Audio DAW is a separate signed-in route. Solo projects are private to the
  current user; band projects are readable to project collaborators and
  writable by owners/editors; song projects follow the song's parent-project
  access rules. Each scope has one saved DAW project.
- `isAdmin` flag **or** bootstrap email (`BOOTSTRAP_ADMIN_EMAILS`) ⇒ admin.
  `app_page_access` and its admin API remain for legacy record compatibility,
  but page grants no longer gate public pages, Studio tabs, or prompt runs.
- Only active users can authenticate or use authenticated pages/APIs. Admins
  can create regular accounts with temporary passwords and deactivate/reactivate
  non-admin users; deactivation revokes sessions but preserves account-owned
  songs, projects, and membership records. Admins cannot deactivate themselves
  or another admin.
- The proxy permits public page routes and the Membership catalog endpoints,
  while redirecting anonymous requests to private pages and APIs. API handlers
  still enforce user/admin authorization for private data and mutations.
- Toolkit tabs map to pageKeys: harmony→`theory-lab`, tuner→`musician-helpers`
  (tuner is embedded inside the Harmony tab; `?tab=tuner` redirects to harmony).
  Progressions is no longer a tab — it renders directly on the home page below
  the Harmony tab area. `/?tab=harmony` is surfaced as a compact navbar link —
  no tab bar is rendered inside the page. The top navbar is sticky at `top-0`
  with compact icon-only controls (language, account/login, theme) and an
  optional page-specific Quick Actions slot. Fullscreen toggle lives next to
  the page title (h1 row).
- Harmony tab contains: "Scales & Keyboard" section (piano + fretboard + scale
  explorer) and "Chords" section (constructor with How-to-Play, per-instrument
  Play chord, follows selected inversion). Titles simplified for brevity.
  Tuner and Metronome have been removed from the Harmony tab (2026-11-21);
  on 2026-12-14, a dedicated Metronome & Tuner section (`MetronomeTunerSection`
  combining `MetronomeCard` and `TunerCard`) was placed as the first section
  on `/` above Theory Lab and Progressions.
- Progressions renders on the home page below the tabbed area as one
  collapsible section: the chord timeline and playback, with the preset
  library (category filter + preset grid) inside the same card — no separate
  "Presets" card and no Chord Voicing Preview.
- **UI/UX** (2026-11-21): AppShell page titles display contextual icons
  (Music/Music2/AudioWaveform/WandSparkles) and stack vertically on mobile. CollapsibleCard
  headers use responsive padding, 44px minimum touch targets, and proper
  chevron button with ARIA labels. All interactive controls maintain WCAG
  2.5.5 touch target minimums. Global CSS includes safe area insets for
  notched devices, reduced motion support, and high contrast mode support.
- **Visual system**: Barlow Condensed display typography, Source Sans 3 body
  typography, and IBM Plex Mono data typography complement a cool sky-blue and
  cyan accent palette over glassy neutral surfaces. The diagonal glass shine
  sweep is removed. In band-filtered Production Studio, valid hex band colors
  replace the workspace's default accent tokens for non-text accents; text
  stays on the default theme palette.
- **Motion & page transitions** (2026-11-22): `PageTransition`
  (`src/components/page-transition.tsx`) wraps AppShell content and replays a
  CSS `page-enter` fade/lift only when `usePathname()` changes — query-string
  navigations (studio tabs, filters) keep state and do not re-animate. Auth
  screens use the same `page-transition` class. The animation has no fill
  mode so its temporary transform cannot trap `position: fixed` descendants;
  `prefers-reduced-motion` disables it.
- Server: protected pages use `requireCurrentUser()` or `AppShell({requireLogin})`
  → `/login`; API: `requireApiUser` (401) / `requireAdminApiUser` (403).
- Known scoping quirk (see REQUIREMENTS NFR/security notes): any song with a
  non-empty `project_slug` is readable by every logged-in user; comments live
  only in per-user localStorage.

## 5. Key flows

- **Register → verify → login**: Better Auth `signUpEmail` (8-char min,
  duplicate reject) → verification JWT email (or fallback URL) → verified gate
  at login → 30-day session. Auth pages run their own server session check and
  redirect logged-in users to `/`; `src/proxy.ts` only enforces "login
  required" for non-public paths and no longer redirects auth pages from a
  cookie, so a stale/revoked cookie can't bounce visitors between `/login` and
  `/`.
- **Password/email self-service**: verify/reset links are claimed once in
  `app_email_token` before Better Auth consumes the JWT; logged-in password
  change (current-password gated, rotates other sessions); email change
  confirms via link to the **new** address (`/account?email-change=`);
  logged-out change via email + current password (`/api/auth/change-password`).
- **Admin user management**: `/account` lists registered users for admins.
  Admins create users with a temporary password (email verification is still
  required) and can deactivate/reactivate non-admin accounts with confirmation;
  deactivation revokes sessions without deleting user data.
- **Songs**: catalog (owned + project-shared) → detail → sections/layers/
  partitures → lyrics/notation modal tabs → band assignment. The Audio DAW is
  a separate `/daw` page and does not appear in the Studio modal.
  The Songs Library sidebar groups songs by band, sorts band/song names
  alphabetically, and offers an all-bands or single-band filter (including
  Solo). The band filter persists per user, and collapsed song entries use
  the band color and accessible song/band labels. Song entries show the
  band/project badge in its band color; the navbar brand uses the PWA app icon.
- **DAW**: `/daw` selects a private Solo, band, or song scope → MIDI/audio
  import → layers (gain/pan/mute/solo) → tempo-ratio playback → note
  edit/quantize → save the scoped project or export a JSON manifest. MIDI
  notes and arrangement state persist in `daw_projects`; audio files remain
  local to the browser and must be re-imported after reload.
- **Tabs**: compact fret.string notes (`0.6` means open sixth string), chord
  groups, rests, and duration directives (with `|` between bars) are converted
  to AlphaTex and rendered as tablature in
  AlphaTab. New tab titles and `.atex` filenames default to the selected song;
  imports of Guitar Pro, MusicXML, Capella, and alphaTex files up to 5 MB are
  also supported. New compositions use a six-line tablature staff with
  standard-tuning string labels and directly editable fret numbers. The staff
  starts with two bars, maps 16th-note positions to meter-aware bars, beats,
  and subdivisions, supports per-bar names as AlphaTex section labels, and
  updates the AlphaTab score when notes, BPM, or time signature change.
  Studio toolbar playback is a single Play/Stop action; ~~standalone Metronome
  and Tuner dialogs~~ removed (2026-12-08), while playback metronome controls
  remain. The workspace opens fullscreen by default, uses selected-band color
  on borders and the New tab icon, and places BPM/time-signature controls on
  the left side of the score toolbar. Advanced AlphaTex source validates and
  re-renders automatically, reports source locations,
  and inserts snippets at the caret. Toolbar actions appear in this order:
  Preview ASCII, Import score, Export, Save, New tab. Saving replaces the song's
  single AlphaTab score; legacy grid partitures remain loadable without a
  saved-compositions history panel. The AlphaTab editor has no legacy-grid
  toggle. Playback
  controls include track visibility/mixing/transpose, speed/volume, seek,
  metronome/count-in/triplet feel, bar-range looping, beat/note audition, MIDI
  event display, output-device/SoundFont selection, and local backing-media
  sync offsets and anchors. Layout, Parchment, slash/numbered notation,
  spacing/scroll/zoom/print controls are available. Stretch and Fill-final-
  system controls are omitted because they are layout-dependent and unreliable.
  Exports include Guitar Pro,
  AlphaTex, MIDI, WAV, and full-score MusicXML. Score-derived ASCII includes
  duration and articulation details. Per-user, per-score display/playback/mixer
  preferences are local and exclude media object URLs. The Visual tab input uses
  a multi-track vertical instrument
  rail. Guitar, bass, and drum tracks can be added, duplicated, removed, edited,
  and auditioned independently before one multi-track AlphaTex score is rendered.
  Drum rows map to General MIDI percussion notes for AlphaTab, playback, and
  MIDI export. Saved partitures use the AlphaTab score model; the latest score auto-loads with
  its song. `src/lib/music/alphatab-score.ts` validates and encodes scores;
  `src/lib/music/musicxml-export.ts` serializes full AlphaTab scores.
- **Composition UX & Theory Bridge** (2026-11-28): Chord progressions can be sent
  directly to the Tab Studio grid; the Interactive Fretboard includes a Chord Finder
  with reverse chord recognition and strumming; the Lyrics Library features line-by-line
  syllable breakdown and chord transposition; the Global Search dialog functions as a
  Command Palette (`⌘K`) with tool navigation and keyboard shortcuts help (`?`).
- **Auth dashboard** (optional): create a project at
  `https://dash.better-auth.com`, copy its API key into
  `BETTER_AUTH_API_KEY`, and redeploy. The hosted dashboard reads users,
  sessions, analytics, and audit logs through the `dash()` endpoints; without
  a key the plugin is not registered and nothing changes.
- **Prompts**: template (song-field or part-scoped) → run on song via Ollama →
  preview → optional apply to the song field.
- **Membership**: free select (instant) → validated billing details → one-time
  order/capture or monthly subscription create/poll/cancel → webhook fetch-back
  sync → payment history and idempotent initial-purchase emails.
- **Client persistence**: `usePersistentState` — first paint from legacy key,
  then per-user `mt:<userId>:<key>` with debounced writes
  (`src/lib/persist.ts`); drafts for tabs/lyrics/songs with restore banners.
- **i18n**: typed 5-locale dictionaries (`en/es/de/fr/ru`, English fallback),
  `LanguageProvider` persisted per user, `<html lang>` switch
  (`src/lib/i18n/*`).

## 6. Repo map (where things live)

- `src/app/` — pages + `api/` route handlers (account, music, membership);
  `src/app/api/auth/[...all]/route.ts` delegates the whole auth surface
  (sign-up/in/out, verify, reset) to Better Auth via `toNextJsHandler`
- `src/instrumentation.ts` — `registerOTel({ serviceName })` so Vercel
  Tracing captures Next.js framework spans alongside infrastructure spans
- `src/components/page-transition.tsx` — pathname-keyed route enter animation
  used by AppShell; `.page-transition` CSS lives in `src/app/globals.css`
- `src/proxy.ts` — cookie-presence gate only (no DB, no auth-page redirects)
- `src/components/music/` — feature clients (toolkit, studio, daw, tabs…)
- `src/components/{auth,account,membership,pwa,ui}/` — cross-cutting UI
- `src/components/ui/glass-surface.tsx` — shared `<GlassSurface>` primitive
  (site-tuned `liquidGlassOptics`, `display:block` default) used by the shell,
  cards, sidebars, form fields, list rows, and modals; `globals.css` supplies
  the `--glass-rim*`/`--glass-dispersion` tokens and the `[data-lg-layer]`
  out-of-flow pin for the layers `<Glass>` injects
- `src/lib/` — `auth.ts`, `access.ts`, `hub-access.ts`, `api.ts`,
  `music/*` (domain libs), `i18n/*`, `persist.ts`, `membership*.ts`
- `src/lib/music/` domain libs:
  - **Core**: `notes.ts`, `pitch.ts` (NSDF pitch detection with DC removal, RMS
    gate, and parabolic interpolation), `tunings.ts`, `tab-grid.ts`, `partitures.ts`,
    `alphatab-score.ts`,
    `progression-presets.ts` (42 presets across 9 categories), `midi-parser.ts`,
    `midi-playback.ts`, `metronome.ts`, `metronome-sound.ts`,
    `instrument-synth.ts`, `keyboard-synth.ts`, `sample-engine.ts`
  - **Theory analysis** (2026-11-21): `roman-numeral.ts`, `mode-interchange.ts`,
    `cadence-detection.ts`, `chord-substitution.ts`, `scale-chord-compat.ts`,
    `key-signature.ts`, `rhythm-patterns.ts`, `chord-voicing.ts`,
    `voice-leading.ts` (parallel fifths/octaves, common tones, smoothness scoring),
    `chord-recognition.ts` (chord type/inversion from note sets),
    `modulation-detection.ts` (key change detection with pivot chords),
    `rhythm-analysis.ts` (time signature/BPM/swing auto-detection),
    `microtonal.ts` (10 microtonal scales with frequency calculation)
  - **Audio** (2026-11-21): `audio-effects.ts` (reverb/delay/compression/EQ/distortion
    chain with presets), `chord-articulation.ts` (7 strum patterns, 8 arpeggio styles)
  - **Export** (2026-11-21): `musicxml-export.ts` (MusicXML 3.1 generation),
    `abc-export.ts` (ABC notation for progressions/melodies),
    `shareable-links.ts` (base64url encoded progression URLs)
  - **AI** (2026-11-21): `ai-suggestions.ts` (Ollama-powered chord suggestions,
    rhyme dictionary, style transfer with fallbacks)
  - **Accessibility** (2026-11-21): `aria-roles.ts` (ARIA props for piano/fretboard/
    DAW/drum components)
  - **Types**: `types.ts` — `ScaleType` union (21 scales), `SCALE_TYPES` constant
- `src/components/music/` — feature clients (toolkit, studio, daw, tabs…) +
  `alphatab-score-viewer.tsx` (client-only AlphaTab rendering/playback) +
  **new components** (2026-11-21): `circle-of-fifths.tsx`, `practice-mode.tsx`,
  `drum-pattern-editor.tsx`, `bass-line-generator.tsx`, `melody-generator.tsx`,
  `progression-export.tsx`, `piano-roll-editor.tsx` (MIDI note creation with
  drag-and-drop), `chord-diagram.tsx` (SVG fretboard diagrams),
  `waveform-visualizer.tsx` (real-time audio waveform/spectrum),
  `song-timeline.tsx` (section arrangement visualization),
  `progression-timeline.tsx` (chord timeline with playhead),
  `song-stats.tsx` (library statistics dashboard),
  `practice-history.tsx` (session tracking with weekly stats)
- `src/components/ui/theme-toggle.tsx` — dark/light theme toggle with system
  preference detection
- `src/hooks/use-keyboard-shortcuts.ts` — global keyboard shortcuts hook
  (Space=play/stop, ←/→=prev/next, ⌘F=fullscreen, ⌘K=search)
- `src/hooks/use-pwa.ts`, `public/manifest.webmanifest`, `public/sw.js`
- `scripts/add-user.mjs`, `scripts/set-password.mjs` — admin DB ops against the
  Better Auth `user`/`account` tables; `scripts/migrate-auth-to-better-auth.mjs`
  (`npm run migrate:better-auth`) copies legacy auth rows on demand
- `docs/` — this documentation (source of truth for behavior)
