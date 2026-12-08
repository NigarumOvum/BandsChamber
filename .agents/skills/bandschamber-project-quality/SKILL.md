---
name: bandschamber-project-quality
description: "Use when implementing, reviewing, securing, or auditing the BandsChamber Next.js app: pages and APIs, Better Auth access, Turso/libSQL schemas and queries, checkout, Production Studio, PWA, i18n, local drafts, dependencies, or docs. Trigger on requests to fix the app, add a feature, review security, run an audit, optimize database queries or N+1 behavior, update dependencies, or keep project docs in sync."
---

# BandsChamber Project Quality

IRON LAW: Read the project source-of-truth docs before editing; code, access
rules, localization, and documentation must agree when the change is done.

## Workflow

- [ ] Step 1: Load project rules ⚠️ REQUIRED
  - Read `AGENTS.md` and `docs/AGENT_PROTOCOL.md`.
  - Read `docs/README.md`, `docs/ARCHITECTURE.md`, `docs/REQUIREMENTS.md`,
    and `docs/ACCEPTANCE.md` before code edits.
  - For Next.js changes, read the matching guide under
    `node_modules/next/dist/docs/`.
- [ ] Step 2: Trace the feature boundary ⚠️ REQUIRED
  - Follow the page/component through API, auth, database, email, persistence,
    and tests as applicable.
  - Gate private pages and every private API independently. Use the existing
    `requireApiUser` / admin helpers; scope reads and writes to the authorized
    user, owner, or collaborator.
  - Keep browser state per-user through `src/lib/persist.ts`; never store
    secrets or server-owned data in client storage.
- [ ] Step 3: Preserve project UX and data rules
  - Add or change UI strings in all five locales under `src/lib/i18n/`.
  - Use typed domain helpers in `src/lib/music/`; add focused Vitest coverage
    for changed pure behavior.
  - Batch independent database reads and writes; ask whether a loop performs
    one query per row. Keep SQL parameterized.
  - Do not cache authenticated API responses or user-specific data in a
    shared cache. Keep band colors on non-text accents.
- [ ] Step 4: Synchronize docs ⚠️ REQUIRED
  - Update architecture, requirements, and acceptance docs for changed
    behavior, APIs, schema, access, or flows. Append requirement numbers;
    never renumber or silently erase history.
- [ ] Step 5: Verify
  - Run `npx tsc --noEmit` and `npm test`; run `npm run build` for UI/API or
    framework changes.
  - For security work, run available local SAST/SCA checks and safe DAST
    probes against the local app. State actual coverage and limitations.
- [ ] Step 6: Report
  - Summarize changed files, checks and results, unresolved risks, and
    follow-up recommendations. Do not claim checks that were not run.

## Anti-Patterns

- Do not add a page gate without a matching API authorization check.
- Do not expose reset/verification tokens from public endpoints.
- Do not cache user-specific API responses or trust client-supplied ownership.
- Do not query the database inside a per-record loop when a batch query works.
- Do not use band colors for text or introduce UI strings in fewer than five
  locales.
- Do not change Next.js APIs from memory; consult the installed version's docs.
- Do not report a security scanner as passed when it was unavailable or not run.

## Pre-Delivery Checklist

- [ ] Relevant project docs and installed Next.js guidance were read.
- [ ] Private data is gated and scoped at each page/API boundary.
- [ ] Changed UI strings exist in all five locales.
- [ ] Related docs and numbered requirements match the implementation.
- [ ] TypeScript, tests, and the required build pass, or failures are reported.
- [ ] Security findings distinguish confirmed issues from residual risks.
