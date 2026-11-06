# Vocabulary pipeline: implemented pilot and expansion decision

2026-11-02. The app uses a small class-note pilot so correctness, recovery and teaching behavior can be checked before larger content acquisition.

## Current contract

Content entries have stable IDs for a particular form/meaning, source locators, review state and optional lemmas/forms. Collections retain source grouping and stable identities internally. Words browses all saved entries, including pending suggestions; flashcard review uses accepted entries globally. Existing selected-class APIs remain available for contextual lesson compatibility. Learner recall status, count and last-review time are stored separately by entry ID. Root families and loose search keys never identify a sense.

The initial 12 records are AI-reviewed adaptations of class notes, with original practice examples. This is not human linguistic certification or a complete textbook import. Al-Bustan remains an acquired scan reference; no full OCR has been run.

## Local JSON import

See [the downloadable example](../public/vocabulary-import-example.json). In My words, import a UTF-8 JSON file, examine the reconciled counts, then commit the preview. New records remain pending; inspect the visible Arabic and meaning, then choose Make flashcard on the individual words you want for personal practice. Source details and examples remain inspectable. A review decision is personal acceptance, not a claim that a publisher or teacher approved the entry.

Required envelope: `version: 1`, `source: {id, title, url}`, `collection: {id, title, description?}`, and `entries`. Each entry requires stable `id`, `arabic`, `english`, and `locator` (or `source.locator`). Optional `root`, `example`, `translation`, `category`, `lemma`, `partOfSpeech`, `usageNotes`, and `forms: [{arabic, label}]` are preserved. Source `license`, `attribution`, `revision`, and `acquiredAt` are retained when supplied. Keep source IDs and locators stable between imports.

The importer accounts for new, unchanged, conflicting and rejected records. Pending is a subset of new. It never guesses that a different meaning is a duplicate because its Arabic has the same loose spelling. Identical reimports add no entries and preserve personal progress. Changed content with an existing ID becomes a conflict for explicit reconciliation; it does not overwrite a learned sense.

JSON imports are a reviewed-pilot tool, not a parser for arbitrary textbook PDFs, Notion exports or Wiktionary dumps. Adapters must preserve raw source snapshots and license evidence outside the browser, then produce the supported envelope. No automatic ongoing sync exists.

## Expansion decision

1. Use actual class notes to prioritize what the learner needs now.
2. Fill a measured lexical gap with a selected Wiktionary/Kaikki sense, preserving language section, revision, attribution and adaptation terms. Do not mix proper names or dialect sections into the default fuṣḥā set.
3. Fill a sentence gap with a direct Tatoeba Arabic–English pair, retaining both authors/IDs/licenses. Check register, spelling, agreement, prepositions and translation alignment; moderation flags are insufficient. Do not automatically add vowel marks and call them source text.
4. Pilot Al-Bustan OCR on varied pages only when the modern learning corpus has a concrete gap that this reference can help resolve. Keep scans, raw OCR, corrected transcription and pedagogical enrichment distinguishable.
5. Build authored dialogues, listening tasks, production practice and assessed progression. Corpus counts do not establish B2.

Primary-source comparisons and access/rights limitations are in [dataset-decision.md](dataset-decision.md) and [content-sources.md](content-sources.md).

## Persistence boundary

The milestone retains versioned browser-local storage, with exact legacy/recovery backups and visible failures. It does not promise unlimited capacity or cross-device persistence. Large corpora, scans and raw OCR belong in separate file/object storage; structured content should move to IndexedDB for a larger offline library or an authenticated database for hosted accounts. That migration must preserve IDs, sources and learner history and be tested under actual quota limits. Do not put a full dictionary into localStorage.

Review selection currently rotates by recall status and last review. It is not a validated spaced-repetition algorithm. Live model quality, browser speech quality and B2 attainment require separate evaluation.

The local pilot uses last-writer-wins saves across browser tabs. Use one tab while editing/importing; account synchronization and conflict-aware writes are later work.
