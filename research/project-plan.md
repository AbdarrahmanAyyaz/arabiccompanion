# Arabic Companion: current project plan

Updated **2026-11-03** following the [vision review](vision-review.md). The primary agent coordinates integration and verification; specialists own bounded tasks. The next product milestone is one complete five-minute session from an actual class pack.

## Delivered local milestone

A selected class collection now drives **Words, Practice and tutor retrieval**. The app has stable entry IDs for particular forms/meanings, provenance and review metadata, separate personal recall progress, JSON import preview and individual acceptance of pending entries. Reimporting unchanged content preserves approval and progress; changed records with existing IDs are reported as conflicts rather than silently overwritten. Search can ignore vowel marks while distinct senses remain separate.

Version 2 browser-local state migrates the prototype's version 1 records, preserves exact recovery/legacy backups and exposes save/recovery failures. The old 500-record reload truncation and first-40-word tutor selection are resolved. Tutor context remains deliberately bounded by relevance, selected collection and payload size; this is not an unlimited context promise. Practice rotates a short queue using status and last review.

The initial 12 entries are **AI-reviewed class-note adaptations**, not human linguistic certification or a complete book import. New imports stay pending until personal acceptance. See [vocabulary-pipeline.md](vocabulary-pipeline.md) for the actual import envelope and boundaries.

The subsequent Grammar milestone adds eight reviewed verb paradigms (past, indicative present, second-person commands) and standalone independent-pronoun learning and recognition. Common/all pronoun scopes, typed recall, optional full-vowel checks, feedback and persisted grammar counters are implemented. It includes current-note لَبِسَ and the five class-linked verbs; tables and examples are authored enrichment. [Verb curriculum and evidence](verb-curriculum.md) records the sources and remaining grammatical scope.

## Verification and remaining limits

The primary agent verified **41 passing automated tests and a passing production build**. Its desktop/mobile browser checks covered collection selection, previewing two pending JSON entries, individually accepting knowledge/flag senses, finding both with علم, practicing them separately, guided-chat disambiguation and English lookup, and preserving selection/review status after reload. A stopped-server check preserved the draft; retry produced one user message. Final layout checks passed at 1440×1000 and 390×844; the mobile document width matched the viewport and no relevant app console errors remained after reload. Screenshots were saved outside the repository. This planning update records the integration owner's evidence.

No complete Notion import, external corpus import, full Al-Bustan OCR or model-weight training has been delivered. Both dictionary scans are acquired; they remain reference scans. Guided preview is explicitly limited. Local Ollama inference is now connected and actual first-pass responses are recorded, with linguistic failures still open; see [quick-launch.md](quick-launch.md). No validated spaced-repetition schedule, placement assessment or complete B2 course exists.

After Grammar integration, 52 automated checks and the production build passed. Browser verification additionally covered verb and pronoun completion, wrong/correct/skip behavior, grammar counters after reload, full-table scope, and critical pronoun vowels with general vowels hidden. Layout checks passed at 1440×1000, 390×844 and 320×760. Grammar remains an AI-reviewed bounded starter set; device speech quality and human linguistic validation are outstanding.

Browser quota still limits capacity; saves use last-writer-wins across tabs. Use one editing/import tab. There is no account system, cross-device sync or shared-user storage isolation.

The local-model integration subsequently passed 62 automated checks and a production build. The one-click launcher started the local model/app, and the browser confirmed local replies, saved chat after reload and visible tutor reference limits. The tutor receives saved notes, selected words, limited recall evidence and relevant grammar. Live linguistic checks found errors in the initial 9B model, so the quality gate below remains open despite successful technical integration.

The 2026-11-03 efficiency pass passed 100 automated checks and the production build. Focused grammar, compact context, full-input limits, upstream cancellation and a local concurrency guard are integrated. Seven fresh live responses, overlap/cancellation/retry checks and prompt-size measurements are recorded in [ai-evaluation.md](ai-evaluation.md). Arabic teaching errors persist, so this closes a bounded engineering task rather than the prototype's learning-quality gate.

## Prioritized next phase

The vision review confirms the current scope and design direction. Complete the current efficiency integration, then prioritize the connected learner experience below. Local inference, smaller prompts and passing software checks do not close the Arabic-teaching quality gate.

| Order | Owner                                                     | Deliverable and acceptance evidence                                                                                                                                                                                                                                                                       |
| ----- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Primary agent, `fusha_specialist`                         | Prepare one actual class pack of 8–12 reviewed words and two verbs. Check contextual senses, vowel marks, forms, prepositions and examples; retain sources and distinguish AI review from human verification.                                                                                             |
| 2     | Primary agent, `frontend_ai_engineer`, `fusha_specialist` | Complete the five-minute loop: review five words, produce two sentences, carry the session into contextual conversation, get concise correct feedback, save one checked word/mistake to review, then reload and resume. Evaluate generated Arabic on fresh prompts; model comparisons serve this outcome. |
| 3     | `fusha_specialist`, project management                    | Map the first coherent A1/A2 unit across listening, speaking, reading and writing with evidence of independent production. Extend toward B2 only through explicit objectives, practice and assessment.                                                                                                    |
| 4     | Content and data specialists                              | Enrich measured gaps using [dataset-decision.md](dataset-decision.md). Dictionary lookup or a bounded OCR pilot should serve a demonstrated learning need. Complete book ingestion is not a prototype prerequisite.                                                                                       |
| 5     | Engineering specialists                                   | Expand storage, authenticated hosting and cross-device access when the validated learning experience requires them. Preserve stable IDs, source records and recall evidence. Keep scans/raw OCR outside browser state.                                                                                    |

Dependencies: actual reviewed class material anchors live evaluation; evaluation findings guide expansion. Source, translation and audio reuse terms must be verified before distribution. No dates or proficiency outcomes are promised.

Implementation inspected: `src/content.js`, `src/arabic.js`, `src/storage.js`, Words/Practice/Talk and tutor/test references. This update changes documentation only.
