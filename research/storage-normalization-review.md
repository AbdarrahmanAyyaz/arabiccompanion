# Storage and Arabic normalization review

Reviewed 2026-11-02. Scope: the existing local prototype and readiness for a small, reviewed class-vocabulary import. This is an audit and proposed design; no application code or stored learner data was changed.

## Decision

Do not bulk-import into the current `words` array. First fix reload loss, separate search normalization from identity, and add a recoverable versioned content/import model. A local prototype can use IndexedDB for structured content and learner records; an account database and cross-device sync are later decisions. PDFs and raw OCR do not belong in localStorage or chat requests.

## Confirmed correctness issues

| Priority | Evidence | Consequence and required behavior |
| --- | --- | --- |
| P0 before bulk import | `src/storage.js:43` keeps only the first 500 words; `src/pages/Words.jsx:33` appends without a corresponding limit. An in-memory probe with 501 valid words reloaded 500. | A learner can save a word successfully and lose it on reload. The next automatic save in `src/App.jsx:34` writes the shortened state. Preserve all accepted records, or reject an import/addition explicitly before changing state. Do not silently truncate. |
| P1 | `src/pages/Words.jsx:27` uses `normalizeArabic` for duplicate rejection; `src/data.js:166` removes harakat. A probe confirmed `normalizeArabic('عِلْم') === normalizeArabic('عَلَم')`. | A legitimate second word is blocked. Search may retrieve both spellings, but identity must distinguish lexemes and senses. Unvowelled input can be ambiguous and should present candidates rather than force a merge. |
| P1 | `src/data.js:172` strips U+064B–U+065F directly in `displayArabic`, including combining hamza. A probe returned `امل` for decomposed `ا\u0654مل`, but `أمل` for composed `أمل`. | Hiding vowels can change spelling for canonically equivalent input. Preserve raw text, compose a separate display representation, and remove an explicitly approved vowel-mark set rather than every combining mark in that range. Include hamza/madda preservation tests. |
| P1 before imports/migration | `src/storage.js:20` resets every unrecognized version; `src/storage.js:27` rejects the entire words collection if any record is malformed; `src/storage.js:72` returns defaults for parse/access errors. The mount save at `src/App.jsx:34` can overwrite a recoverable malformed or newer-version payload with defaults. | Preserve the original payload before repair/migration. Report recovery status, quarantine bad records, and stop automatic replacement for unknown versions. Distinguish no saved state, corrupt saved state, and unavailable storage. |
| P1 before imports | `src/storage.js:29` checks only that required fields are strings. IDs need not be unique or nonempty; status is not an enum. `src/pages/Practice.jsx:22` updates every word with a matching ID. | Imported duplicate IDs can couple unrelated recall state. Validate uniqueness, required nonblank values, record types, status/review enums and references before commit. |

Priority reflects the next import milestone, not a production severity assessment. The 12-word starter experience does not currently exceed the 500-word cap.

## Prototype limitations to resolve deliberately

- **Tutor context:** `src/pages/Talk.jsx:61` and `tutor.mjs:27` select the first 40 words and discard IDs, senses, sources and review state. This is a bounded request context, not loss from the saved corpus. Replace positional selection with retrieval from the selected lesson plus relevant reviewed entries, maintaining a bounded payload and source IDs. Test a target outside the first 40.
- **Conversation history:** `src/pages/Talk.jsx:52` and `src/storage.js:63` retain 40 messages; requests use 16 (`src/pages/Talk.jsx:59`). This is a retention choice, not durable long-term memory. Explain the limit or add a separately retained conversation model; do not imply full prior-chat recall.
- **Notes:** `src/storage.js:24` and `tutor.mjs:26` cap notes at 6,000 characters. An import must retain the full source separately and select excerpts for context rather than silently store only an excerpt as the original.
- **Progress and content:** `src/data.js:13` puts learner `status` on content; `src/pages/Practice.jsx:19` overwrites that status and increments a single review counter. There is no per-answer evidence, timestamp, due date or scheduling model. Reimporting revised content must not reset recall evidence.
- **Coverage:** `src/pages/Practice.jsx:7` takes the first five after a Review-first sort. It does not rotate reliably through a large collection or schedule by due date; words after the first five can remain unpracticed indefinitely.
- **Provenance:** the starter array (`src/data.js:4`) has no per-entry source, page, revision, review approval or license references. `crypto.randomUUID()` on manual additions (`src/pages/Words.jsx:37`) is fine for newly authored records, but is not an idempotent source-import identity strategy.
- **Persistence failure:** returning `false` from `persistState` (`src/storage.js:76`) and displaying a warning (`src/App.jsx:35`) is useful. The warning disappears after 4.5 seconds (`src/App.jsx:39`), and there is no export/retry/recovery route. Before accepting large imports, make unsaved state persistent in the UI and offer export/retry.
- **Isolation and backups:** settings correctly disclose browser-local storage (`src/pages/Settings.jsx:75`). There is no account boundary, cloud backup or sync; these remain unimplemented rather than assumed capabilities.

## Minimum record model

Use stable opaque IDs and explicit relationships. The following describes logical records, not a mandated database schema:

| Record | Minimum fields and invariants |
| --- | --- |
| `source` | `sourceId`, title, author/maintainer, URL, edition/release, acquisition time, file/release checksum, access and rights metadata. Text, translation and audio may have separate rights. |
| `sourceRecord` | `sourceRecordId`, `sourceId`, stable source locator (record ID or volume/page/region), immutable raw text/OCR, extractor version and confidence, source-content hash. Preserve OCR output as evidence; corrections are derivatives. |
| `entry` | `entryId`, type (`lexeme`, `expression`, `sentence`, `grammarNote`), language/register, reviewed display text, source-record links, review state (`pending`, `approved`, `rejected`), revision, reviewer and rationale. Only approved revisions enter teaching by default. |
| `sense` | `senseId`, `entryId`, definition/gloss and language, optional grammatical/preposition information, source/review links. A shared written form may have several senses; a root alone is never identity. |
| `form` and relationships | `formId`, `entryId`, exact form, grammatical features, optional relation to lemma/root family and evidence. Link inflections, example sentences and translations to the appropriate entry/sense. Preserve meaningful differences. |
| `lessonMembership` | `lessonId`, `entryId`/`senseId`, source chapter/page and order. One entry can occur in several lessons without duplicate lexical content. |
| `learnerItem` | local learner/profile ID, `senseId` or explicit practice target, saved state, scheduling state. Store separately from shared content. Do not call a single recalled answer mastery. |
| `reviewEvent` | immutable event ID, learner ID, target ID and revision, timestamp, prompt/activity, response outcome and support used. Derived scheduling can be rebuilt from evidence. |
| `importRun` | run ID, source/version, input hash, parser/normalization versions, counts, quarantined errors, commit status and rollback reference. |

A normal word card can present this model simply. These fields belong in the content pipeline, not as mandatory learner-facing form fields.

## Arabic text policy

1. Keep the source bytes/raw transcription unchanged, with provenance. Never write a search-normalized value over source or reviewed Arabic.
2. Produce a canonical comparison/display form with NFC. Keep NFKC compatibility folding, if needed for Arabic presentation-form input, in a separately versioned search-index operation with tests; it is not semantic identity.
3. Produce a broad search key that can ignore approved optional vowel marks and tatweel. Keep any additional hamza/alif or Arabic/Persian-letter alias policy explicit and search-only. Do not fold `ة` into `ه` or `ى` into `ي` as lexical identity. Search should rank exact forms above loose matches.
4. Use separate policies for search, exact matching, vowel-aware exercises and recall grading. The current `normalizeArabic` is used for several purposes; passing a broad search match must not validate harakat correctness or identify a sense.
5. Root families are relations, not keys. `عِلْم`, `عَلَم` and other forms can be connected without merging their meanings, review state or pronunciation. Diacritics alone also do not disambiguate every sense; source sense IDs or reviewed editorial mapping are necessary.

## Safe import and migration flow

Acquire source and provenance → parse into staging → preserve immutable raw records → validate and quarantine → fuṣḥā review → preview reconciled totals → atomic commit → verify retrieval, recall and reload.

- Use stable source record identifiers where available. For page OCR, record PDF checksum plus page/region and an extraction revision. OCR reruns are source revisions, not automatically new learning entries or automatic semantic merges.
- Link source records to reviewed entry/sense IDs. For source records lacking stable IDs, use hashes to detect exact reimports, and require a reviewable reconciliation for changes. A normalization key is not a unique constraint.
- Repeat imports must report unchanged/updated/new/conflicting records and leave learner events and schedules untouched. A changed meaning or material correction needs an explicit revision policy.
- Before migrating v1, retain a recoverable export of the exact payload. Validate into a new schema, keep existing word IDs and progress, and record that legacy `status` is limited evidence with no invented review history. Switch the active schema only after verification; preserve rollback data.
- Do not proceed to account storage without an explicit per-learner ownership boundary and isolation tests. No cloud database work is required to prove the first local import.

## High-value acceptance tests

1. A 501/1,000-entry fixture survives add/import, save and reload with exact count and IDs; simulated quota failure leaves the previous committed dataset intact and reports unsaved changes.
2. `عِلْم` and `عَلَم` remain distinct, both match a broad `علم` search, and recall history does not cross between them. Identically spelled senses also remain distinct.
3. Composed/decomposed hamza and madda render consistently with vowels on/off; tatweel and optional vowels affect search only. Exact vowel exercises reject a materially wrong vocalization.
4. Importing the same source twice produces no new entries/events. A source update preserves learner progress and exposes conflicts. All counts reconcile, including rejected and pending records.
5. A malformed record, duplicated ID, invalid review status, unknown schema version and malformed JSON preserve the original backup; recovery does not silently overwrite it on mount.
6. A selected lesson containing a word after index 40 drives tutor retrieval; due words after index 500 remain reachable. Pending/rejected entries stay outside teaching results.
7. Review events survive content reimport and migration; an empty collection remains intentionally empty rather than resurrecting starter words (`src/storage.js:28` currently rejects empty arrays).
8. Every teaching entry resolves to a reviewed revision and source locator. Raw OCR is never promoted just because a PDF downloaded successfully.

## Verification performed

All 8 existing Node tests passed (`tests/tutor.test.mjs`). Additional read-only in-memory probes confirmed the 501→500 reload truncation, the homograph collision, whole-collection fallback after one malformed record, unknown-version fallback and decomposed-hamza display loss. No browser storage was mutated. These probes are evidence of current behavior; the proposed acceptance tests above have not yet been implemented.

## Next three tasks

1. **Storage/normalization owner:** implement lossless loading and explicit recovery/migration behavior; split display/search/identity policies and add the targeted regression cases above. Coordinate review of Arabic character policy with the fuṣḥā specialist.
2. **Storage owner with fuṣḥā review:** implement staging/provenance and stable entry/sense IDs for one small class lesson, plus an idempotent import dry run and progress-preserving commit. Pilot size is a product/content decision; do not start full-dictionary OCR as a prerequisite.
3. **Frontend/AI owner with storage owner:** make Words, Practice and tutor retrieval use the same selected reviewed lesson and targets, including records beyond old positional caps. Verify the complete import→review→conversation→reload loop before expanding content.
