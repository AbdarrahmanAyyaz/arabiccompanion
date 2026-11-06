# Reviewed class-set implementation contract

Working contract, 2026-11-02. This milestone remains local to this browser; a shared hosted product and full dictionary OCR are later work.

## State v2

- `entries`: flat lexical/example records with stable `id`, `arabic`, `english`, `root`, `example`, `translation`, `category`, optional `lemma`, `partOfSpeech`, `forms`, mandatory `source` object (`id`, `title`, `url`, `locator`), and `reviewStatus` (`ai-reviewed`, `personal`, `pending`, `rejected`). AI review is explicitly not human verification.
- `collections`: `{id, title, description, entryIds}` records. Initial IDs: `feelings`, `daily-life`, `personal`. The feelings collection contains the existing eight feelings entries; daily-life the other four; personal holds legacy/manual additions.
- `selectedSetId`: one valid collection ID, default `feelings`.
- `progress`: map keyed by entry ID, holding `{status, reviewCount, lastReviewedAt}`. Old `status` is preserved as limited recall evidence; no history is invented.
- `importRuns`: reconciled import summaries with source/version and new/unchanged/conflict/pending/rejected counts.
- Existing notes, preferences, level, chat, lessonStep, lessonComplete, reviews stay supported. Only the authored feelings set has a structured lesson; other sets support Words, Practice and Talk without falsely claiming authored lesson exercises.

## Shared functions (owned by primary agent in src/content.js)

- `createCatalog()` → `{entries, collections}`; `getSelectedCollection(state)`; `getWords(state, {all = false} = {})` → accepted selected entries projected with progress `status` (all=true returns all accepted entries).
- `selectPracticeWords(state, limit=5)` → selected entries ordered Review first, then New, then least recently practiced; no mastery claim.
- `reviewWord(state, id, remembered, now=Date.now())` → patch `{progress, reviews}`.
- `selectTutorWords(state, query, limit=24)` → bounded relevant selected entries with IDs/source metadata retained; never first-N across the global corpus.
- `prepareImport(state, payload)` → validated staged result `{entries, collections, summary, errors}` without mutations. Payload `{version:1, source:{id,title,url}, collection:{id,title,description}, entries:[...]}`. Stable IDs, explicit source locator and review state required. No automatic approval of external imports. Review/import counters reconcile; conflicts never overwrite content or progress silently.
- `commitImport(state, staged)` → patch `{entries,collections,importRuns,selectedSetId}`. Repeated identical imports are idempotent. Only validated staging can commit.

## Ownership

- Storage specialist: `src/storage.js`, new `src/arabic.js`, normalization exports at end of `src/data.js`, storage/normalization tests. Keep `defaults`, `loadState`, `persistState` exports, and add `loadStateResult` with recoverable status/raw payload for App. Do not touch seed records in data.js.
- Fuṣḥā specialist: new `src/pilot-metadata.js` supplies per-seed linguistic metadata and source notes; no changes to existing app files. Validate proposed preview examples with frontend engineer.
- Frontend/AI specialist: `src/App.jsx`, all existing pages/components as needed, `tutor.mjs`, UI CSS additions and tests specific to conversation. Uses the shared content functions above.
- Primary agent: `src/content.js`, content/import tests, research integration, acquisition pilot if warranted, final end-to-end verification.

No new cloud provider or paid service is needed to demonstrate this milestone. Keep failed/corrupt/newer-version saved data recoverable; avoid silent replacement on startup. Display persistent unsaved/recovery feedback with export and retry. Keep large scans and OCR outside browser storage.
