# BandsChamber Studio — Acceptance Criteria & MVP

## Acceptance criteria per area

- **Toolkit**: fresh login with zero grants sees Harmony + free banner;
  theory/progressions/piano (+QWERTY/MIDI) all sound and persist prefs across
  reload. The Interactive Fretboard labels frets 1–12 with inlays, plays on
  click or hover after enabling Hover Play, highlights the root vs. in-scale
  frets, shows the last-played note/Hz/string/fret, and scrolls horizontally
  on phones. Progressions renders directly on the home page below the Harmony tab
  area. Navbar shows compact harmony link; fullscreen button is next to the page
  title; navbar controls are icon-only. Chord Constructor How-to-Play Play chord
  sounds per instrument and follows inversion; Progressions has no Chord Voicing
  Preview section. Metronome and Tuner removed from Harmony tab (2026-11-21)
  and restored as the first section on `/` (`MetronomeTunerSection`:
  side-by-side `MetronomeCard` and `TunerCard` on desktop, stacked on mobile,
  persisting collapse state and settings per user, with live metronome
  parameter adjustments, low-bass-capable NSDF mic pitch detection, mic error
  feedback, and 5-locale UI strings) (2026-12-14).
  (FR-012, FR-016–FR-019, FR-041, FR-042, FR-117)
- **Music theory analysis** (2026-11-21): Roman numeral analysis labels any
  progression in any key/scale; mode interchange detects borrowed chords with
  source mode; cadence detection finds Authentic/Plagal/Half/Deceptive/Backdoor/
  Ritardando/Imperfect/Phrygian Half patterns; chord substitution suggests
  tritone/major-minor swap/extensions/diatonic/rootless options; scale/chord
  compatibility maps Perfect/Good/Okay/Avoid ratings; key signatures show all
  12 major/minor keys with relative and closely related keys; rhythm pattern
  library provides 12 presets across 8 categories; chord voicing generates
  Close/Open/Rootless/Drop 2/Drop 3/Shell/Cluster options. (FR-044–FR-051)
- **Interactive tools** (2026-11-21): Circle of Fifths renders interactive SVG
  with key details and related keys; Practice Mode provides ear training with
  stats and streaks; Drum Pattern Editor offers 16-step sequencer with MIDI
  export; Bass Line Generator creates lines in 4 styles; Melody Generator
  creates melodies in 4 styles; Progression Export downloads MIDI or text;
  keyboard shortcuts (Space/←/→/⌘F/⌘K) work globally. (FR-052–FR-058)
- **Music theory extended** (2026-11-21): Voice leading analysis detects parallel
  fifths/octaves and suggests improvements; chord recognition identifies chords
  from note sets; modulation detection finds key changes with pivot chords;
  rhythm analysis auto-detects time signature/BPM/swing; 12 extended progression
  presets in K-Pop/J-Pop/R&B/Film/Metal categories; 10 microtonal scales with
  frequency calculation. (FR-059–FR-064)
- **Audio engine extended** (2026-11-21): Effects chain applies reverb/delay/
  compression/EQ/distortion with presets; chord strumming provides 7 patterns
  and 8 arpeggio styles. (FR-065–FR-066)
- **UI extended** (2026-11-21): Piano Roll Editor for MIDI note creation;
  Chord Diagram Generator for fretboard visualization; Waveform Visualizer
  for real-time audio; Song Structure Timeline for arrangement; Theme Toggle
  with system preference detection; persisted theme and locale preferences
  hydrate without server/client markup mismatches; Mobile Responsive CSS utilities;
  Progression Timeline with playhead. (FR-067–FR-073)
- **Data & Analytics** (2026-11-21): Song Statistics Dashboard shows keys/
  genres/bands distribution; Practice Session Tracking logs and displays
  weekly stats. (FR-074–FR-075)
- **Export formats** (2026-11-21): MusicXML export for notation software;
  ABC notation export; shareable progression links via URL encoding.
  (FR-076–FR-078)
- **AI features** (2026-11-21): AI chord progression suggestions via Ollama
  with fallback; AI rhyme dictionary; AI style transfer for progressions.
  (FR-079–FR-081)
- **Accessibility** (2026-11-21): ARIA roles for piano/fretboard/DAW/drum
  components with proper labels and keyboard navigation. (FR-082)
- **UI/UX enhancements** (2026-11-21): AppShell displays page icons and
  responsive title layout; CollapsibleCard uses mobile-friendly padding,
  touch targets (44px min), and proper chevron button with ARIA labels;
  Theory Lab uses simplified titles ("Scales & Keyboard", "Chords"),
  icon-only mode toggles on mobile, and scrollable piano/fretboard;
  Progression client uses one "Progressions" section (builder and preset
  library together), responsive playback settings, icon-only buttons on
  mobile, and smaller chord tiles. Global CSS includes safe area insets,
  reduced motion support,
  high contrast mode, and horizontal overflow prevention. (FR-083–FR-088, FR-096)
- **Studio**: create song → edit lyrics/metadata/sections/layers/partitures
  → Songs Library groups entries by band, sorts groups/song titles, and its
  filter shows all bands, one band, or Solo and persists per user; collapsed
  entries identify their band by color and accessible label → catalog filters
  find it (active-filter and result counts shown, clear-all works) → modal
  lyrics/notation modal tabs open → grid↔ASCII round-trip (grid zoom and
  playhead bar/beat readout work) → band assign → collaborator sees the
  shared song. Song parts and collaborator membership are written in batches,
  not one database round trip per row. (FR-020–FR-028, FR-089, NFR-001)
- **Audio DAW**: `/daw` is visible to signed-in users and offers Solo, band,
  and song project scopes. Saving and reloading restores MIDI notes and
  arrangement settings; band/song writes respect collaborator edit access.
  Audio file metadata is retained, but audio files must be re-imported after
  reload. (FR-105)
- **Prompts**: create template → run on song via Ollama → preview output →
  apply writes the correct field; denied without both page grants.
  (FR-029–FR-030)
- **Membership**: free select works with PayPal unconfigured; with sandbox
  creds, lifetime order + monthly subscription + cancel + history reconcile;
  webhook updates survive restart. (FR-031–FR-036)
- **Account/Auth**: full register → verify → login → forgot → reset →
  change-password → change-email → logout cycle passes on Better Auth
  (`better-auth.session_token`, single-use verify/reset ledger); legacy
  `app_user` rows are migrated with the same ids so membership and songs stay
  attached; account remains private and registered-user name edits work.
  Admins can create users with temporary passwords, and deactivate/reactivate
  non-admin accounts with confirmation; deactivation revokes sessions, blocks
  sign-in, and preserves account data. Self/admin deactivation is rejected.
  (FR-001–FR-010, FR-090, FR-100, FR-104)
- **PWA/i18n**: installable from a production build using the footer affordance
  (no Install App control in the sticky navbar); offline reload shows
  pill + shell; `/api/` responses are never served from Cache Storage and the
  legacy API cache is cleared on logout and service-worker activation; locale
  switch translates chrome + music strings and persists per user; footer
  links/CTAs resolve. (FR-037–FR-040, FR-099)
- **UI / glass**: navbar, footer, page panels, dashboard & collapsible cards,
  sidebars, form fields, list rows, and modals all show the liquid-glass
  refraction layer over the existing glass CSS; on Safari/Firefox surfaces
  still frost/tint/edge-light (no live-DOM bend); the injected layers cause no
  layout shift and focus order stays intact. (FR-043, NFR-008)
- **Motion & observability** (2026-11-22): navigating between routes fades/
  lifts the page content once per path change (studio tab query changes do
  not replay it); reduced-motion users see instant swaps; Vercel Web
  Analytics is enabled and `<Analytics />` mounts; production requests appear
  in Vercel Traces at 10 % sampling with `bandschamber-studio` spans.
  (FR-091, NFR-009)
- **Studio Workspace multi-fretboard & auto-load** (2026-11-28): In Studio
  Workspace notation / Tab Studio, users can add multiple fretboards with
  distinct instruments/tunings; playback plays across all fretboard tracks
  simultaneously; ASCII preview renders all fretboard tracks dynamically;
  the toolbar opens ASCII preview in a modal; selecting a song
  automatically loads its most recent saved fretboard composition partiture.
  (FR-092)
- **Studio Workbench Superpowers & UX** (2026-11-28): Fretboard tracks support
  Mute, Solo, Volume sliders, track duplication, octave transpose, and MIDI
  file export (.mid); Theory Lab progressions bridge directly to Tab Studio;
  Interactive Fretboard provides a Chord Finder with reverse chord recognition;
  Lyrics Library includes a line-by-line syllable guide and chord tag transposition;
  the Global Search dialog serves as an interactive Command Palette (`⌘K`) with
  shortcuts cheat sheet (`?`). (FR-093–FR-095)
- **AlphaTab score workflow**: Create tabs from fret.string notes (`0.6` means
  an open sixth string), chord groups `(0.6 2.5)`, `r` rests, and duration
  directives such as `:8`; `|` separates bars. Import supported Guitar Pro,
  MusicXML, Capella, or alphaTex scores up to 5 MB. Rendering shows the
  tablature in AlphaTab; the toolbar-triggered ASCII modal previews the
  generated output, including score rhythm and articulation details.
  New tab titles and filenames default to the selected song title. Toolbar
  actions appear in this order: Preview ASCII, Import score, Export, Save,
  New tab. New visual scores start with two bars; the editable 16th-note staff
  follows the selected time signature, supports bar names, and updates the
  rendered score when notes, BPM, or meter change. A vertical instrument rail
  can add, select, duplicate, and remove guitar, bass, and drum tracks; each
  track previews independently and the rendered AlphaTab score contains every
  instrument. The score toolbar exposes
  one dynamic Play/Stop button; ~~on-demand Metronome and Tuner dialogs~~
  removed (2026-12-08). The workspace opens fullscreen, uses the selected
  band's color on workspace borders and the New tab icon, and places BPM and
  time-signature controls at the left of the score toolbar. Playback cursor,
  seek, speed, metronome, count-in, selected-bar loops, and
  note audition work. Track visibility/mute/solo/volume/pan/transpose and score
  layout/notation/zoom/spacing/scroll/print controls work, including Parchment;
  low-value Stretch and Fill-final-system controls are removed because they
  provide no reliable visible effect for all score layouts. Slash/numbered
  notation, SoundFont and output-device selection, and MIDI
  activity. Advanced AlphaTex inserts at the caret and reports source locations.
  Guitar Pro, AlphaTex, MIDI, WAV, and full-score MusicXML exports download
  from the toolbar's format menu;
  local backing audio/video supports offset and bar-anchor cursor sync.
  Per-user, per-score view and mixer preferences survive reloads without
  persisting local media URLs. New AlphaTab compositions use a six-line
  tablature staff with string labels, fret numbers on string lines, chord
  entry, and bar controls; the staff aligns to 16th-note positions with
  measure, beat, and subdivision guides. Staff edits and advanced AlphaTex
  edits automatically update the rendered score, while invalid AlphaTex cannot
  be saved as current. Saving replaces the song's single AlphaTab score, with
  no AlphaTab score history panel or "save as new" version action. The
  AlphaTab editor has no legacy-grid switch, and existing grid partitures and
  MIDI/ASCII workflows remain available through their compatibility path.
  (FR-097–FR-098, FR-109, FR-112–FR-113, FR-116)
- **Public access and membership**: anonymous users can load the Music Toolkit,
  public aliases, and membership plans; anonymous requests to Account,
  Production Studio, Prompt Library, and private APIs are gated. Membership
  plans/config are public, but subscription state and actions require sign-in.
  Production Studio is linked for all signed-in users; Prompt Library’s navbar
  link appears only for `b.pdrn.rdz@gmail.com`. (FR-100–FR-101)
- **Paid checkout records and notices**: signed-in users must provide valid
  contact and billing details to start paid PayPal checkout. The details,
  marketing opt-in state/timestamp, and payment/subscription identifiers persist
  with the purchaser record. Successful one-time capture and initial monthly
  activation attempt a receipt to the buyer and notice to the configured admin
  address at most once per recipient under concurrent/retried callbacks;
  recurring renewals send neither. Delivery failures are logged and reported
  without reverting an active payment. (FR-111)
- **Production Studio compact UI**: the Song workspace title/description row is
  absent; the navbar keyboard action opens the Studio shortcuts dialog; the
  always-visible, non-collapsible Shared Production card is titled "Bands
  Workspaces", places its description to the right of the title, and keeps band
  filters before New Band in the header. Song count, search, view toggle,
  Advanced Search, and New Song appear in its final row.
  (FR-102–FR-103)
- **Studio exit and visual system**: closing Studio prompts only when the
  lyrics or notation editor has unsaved edits; Save & exit waits for editor
  saves, and pin controls are absent. The global control/highlight palette is
  sky blue and cyan in light and dark themes. Selecting a band applies its
  valid hex color to non-text Studio accents; text uses default theme colors,
  and primary actions retain readable text on neutral surfaces.
  Display/body/mono fonts are Barlow Condensed, Source Sans 3, and IBM Plex Mono;
  glass surfaces have no diagonal white shine sweep. (FR-106–FR-108, FR-110)

- **Band accent readability**: no Production Studio text or band/project label
  uses the selected band's custom color. Band color remains available for
  non-text accents and primary action outlines. (FR-110)
- **SEO crawlability**: `/` and `/membership` have unique canonical metadata
  and are the only sitemap entries; other pages inherit noindex, `robots.txt`
  blocks `/api/`, and production canonical URLs resolve from site configuration.
  Vercel Analytics loads only on Vercel deployments. (FR-114, NFR-009)
- **Music widget accessibility**: drum grids expose localized labels and
  pressed states, keep one tab stop, and move focus in four arrow-key
  directions; timeline chord content is a labeled list and playback updates do
  not use a live region. (FR-115, NFR-011)
- **Project list performance**: project member and song-count reads are scoped
  to the visible project set and supported by lookup indexes, with no
  per-project query loop. (NFR-010)

## MVP definition (agreed)

**MVP = all currently implemented features, monetization free-first.**

MVP is done when every FR-001–FR-110 passes with:

1. PayPal **sandbox or unconfigured** (paid buttons degrade gracefully to
   "not configured"); live payments are Phase 2.
2. Ollama **optional** — prompt-run failure must never break song CRUD.
3. Production-build PWA installable; 5-locale chrome complete; no
   console-blocking errors; per-user drafts intact across sessions.

## Phase 2 (explicitly out of MVP)

Live PayPal verification + webhook signature hardening + plan-gating
enforcement (plans display but don't gate features yet); shared (DB-backed)
comments; **DAW audio recording** (microphone input, waveform editing, live
audio tracks alongside MIDI); rhyme suggestions; API/DB/e2e test coverage;
central auth middleware; collaborator-endpoint scoping; song-visibility
tightening; accessibility audit (contrast/keyboard navigation for all
interactive elements).
