# Fuṣḥā specialist: initial review

Reviewed 2026-11-02. Scope: `vision.md`, `src/data.js`, `tutor.mjs`, the content-source and import-readiness reports, plus the lesson and word-addition flows. This is an AI-assisted editorial review of the current prototype, not a full textbook audit or validation of live-model replies. No app code or source PDFs were changed.

## Current Arabic

The 12 seed entries have no obvious incorrect roots or core grammatical errors. In particular, these teaching examples are sound:

- أَشْعُرُ بِالْفَرَحِ. — I feel joy. The noun after بِـ is genitive.
- أَتَمَنَّى لَكَ التَّوْفِيقَ. — I wish you success. لَكَ identifies the recipient; التَّوْفِيقَ is accusative.
- أَسْتَمْتِعُ بِتَعَلُّمِ الْعَرَبِيَّةِ. — I enjoy learning Arabic. Preserve the بِـ complement.
- أُخَطِّطُ لِلسَّفَرِ. — I am planning to travel. Preserve لِـ here.

Stylistic recommendation, not a grammar correction: replace the seed example أَنَا سَعِيدٌ بِهَذَا الْيَوْمِ / “I am happy with this day” with the simpler أَنَا سَعِيدٌ الْيَوْمَ. / “I am happy today.” This makes the intended everyday sense easier to teach. أَشْعُرُ بِالْأَمَلِ is also grammatical; لَدَيَّ أَمَلٌ can be introduced later as another useful expression rather than presented as a correction.

## Confirmed issues and instructional risks

1. **Distinct lexical items cannot coexist through the current add-word flow.** `normalizeArabic` in `src/data.js` removes vowel marks; `Words.jsx` uses that output as its duplicate key. Both عِلْم (“knowledge”) and عَلَم (“flag”) become علم. Retain separate sense/lemma IDs and vowelled forms; use the loose key only to retrieve possible matches. Root identity is also insufficient: one root supports multiple lemmas and meanings.

2. **The guided preview misreads definition requests and negation.** Direct local calls to `previewReply` produced a happiness follow-up for ما معنى سعيد؟ and أنا لست سعيدًا., and a thank-you/wish response for ما معنى أتمنى؟. Emotion branches run before the dictionary branch, and keyword matching does not interpret negation. Prioritize explicit lookup intent; constrain the preview to supported utterances or ask a neutral clarification when meaning is unsupported. These examples must also become live-tutor evaluation cases; preview fixes alone do not validate the AI.

3. **Inflected forms are stored as undifferentiated “words.”** The seeds mix first-person verbs, nouns and adjectives without part of speech, lemma, grammatical features or sense IDs. A root label cannot supply the missing information. The current record cannot distinguish “I feel” from the dictionary headword or track the adjective's feminine form explicitly.

4. **Accepted classroom content has no per-entry provenance or editorial status.** The UI says that practice is original and based on class notes, which is appropriately limited, but the data does not retain which note, passage, date or reviewer supports each item. A chapter-wide label must not later be mistaken for verified textbook page coverage.

## Minimum lexical specimen

These are editorial specifications for future records, not imported or fully approved dataset entries. Keep the existing contextual form while adding the lemma and features:

| Current form | Dictionary lemma / present stem | Type and relationship | Teaching information |
| --- | --- | --- | --- |
| أَشْعُرُ | شَعَرَ / يَشْعُرُ | Form I verb; first-person singular present | In this sense, أَشْعُرُ بِـ + feeling noun. Initial أَـ here is a person prefix, not evidence of Form IV. |
| أَتَمَنَّى | تَمَنَّى / يَتَمَنَّى | Form V verb; first-person singular present | أتمنى لك التوفيق; distinguish wishing a thing from an أَنْ clause. |
| أَسْتَمْتِعُ | اِسْتَمْتَعَ / يَسْتَمْتِعُ | Form X verb; first-person singular present | اِسْتَمْتَعَ بِـ. |
| أَشْتَرِي | اِشْتَرَى / يَشْتَرِي | Form VIII verb; first-person singular present | Takes a direct object, e.g. كِتَابًا. |
| أُخَطِّطُ | خَطَّطَ / يُخَطِّطُ | Form II verb; first-person singular present | In the current example, خَطَّطَ لِـ. |
| سَعِيدٌ | سَعِيد | Masculine singular adjective, nominative surface form | Related feminine سَعِيدَة; keep the “happy” sense separate from the personal name and “fortunate/lucky” sense. |

Preserve source vowel marks exactly; store corrected pedagogical vocalization separately. Treat shadda, internal vowels and final case/mood marks as different instructional features. A display toggle may hide them, but must not erase the underlying distinctions or silently dictate answer grading. Masculine address in the preview is valid; offer feminine agreement when appropriate rather than marking one form universally correct.

## Al-Bustan ingestion requirements

The new local files in `output/pdf/` are scans, not structured vocabulary. This review did not inspect or OCR those full volumes. Before importing entries:

- Keep the immutable scan, volume, scanned page index, printed page number and entry crop coordinates. Those page numbers can differ.
- Pilot a varied set of entries: vocalized homographs, weak verbs, derived forms, multiple senses, cross-references and column/page continuations. Inspect punctuation and marks used to distinguish headwords from definitions.
- Preserve raw OCR and confidence separately from transcription, lemma analysis and pedagogical examples. Never promote a guessed root or invented missing vowel as source text.
- Separate historical/classical, modern standard and specialist senses. A historical dictionary's inclusion of a word does not establish that it belongs in an adult A1 daily-life lesson.
- Use Al-Bustan as an Arabic lexical reference. Its Arabic definitions do not provide validated English translations, recordings, lesson order or CEFR levels. Record the separately authored or sourced enrichment.
- Resolve the applicable edition/use terms under the existing source-acceptance process before distribution. File access does not itself supply those terms.

## Acceptance criteria for the first lesson corpus

- Every accepted item has a stable sense/form identity, source reference, register and editorial state; uncertain records remain outside daily practice and tutor retrieval.
- Meanings, lemma/form analysis, agreement, prepositions and sentence translations are checked together. No wrong meanings or forms remain in the released pilot.
- Tests preserve عِلْم versus عَلَم and شَعَرَ versus أَشْعُرُ; optional-vowel searching can find both without merging them.
- Feedback accepts valid variants in open production. Exact-choice exercises may require their authored answer, but must not imply that another grammatical expression is wrong Arabic.
- A lesson assesses comprehension and supported production, then later independent use. Adult literacy is assumed; lexical totals and book completion do not establish B2.
- Tutor evaluation includes explicit definitions, negation, masculine/feminine agreement, unknown words, conflicting notes and source uncertainty. Keep modern everyday fuṣḥā as the default and label Quranic/classical quotations separately.

## Next three tasks

1. Specify and migrate the seed records to lemma/sense/form relationships with provenance and separate learner progress; make homograph-safe identity a release condition before bulk import.
2. Produce a small fully reviewed feelings lesson from the current class notes, including natural sentences, preposition patterns and masculine/feminine variants; fix the confirmed preview intent failures.
3. Run an Al-Bustan OCR pilot on approximately 10 deliberately varied pages, record extraction failure modes and review effort, then decide whether larger-scale extraction is worthwhile alongside the reusable lexical/sentence sources.
