# Quick launch decision

Updated 2026-11-03. User chose this computer first, with a local model on an Apple M5 Pro / 48 GB Mac. Prioritize a working personal tutor before dictionary-scale ingestion. The [vision review](vision-review.md) now focuses the next product milestone on one complete five-minute class-pack loop.

## What is already implemented

- Local responsive web app, word collections, import review, class notes, daily practice, grammar/verb/pronoun exercises and browser-local persistence.
- Server-side Ollama, OpenAI Responses and explicit guided preview modes. A configured live provider never silently substitutes preview replies.
- The LLM request includes selected relevant accepted vocabulary and notes. A separate dictionary is useful for sourced lexical lookup, but is not required for open-ended conversation.
- Relevant authored verb/pronoun reference facts are supplied for matching grammar questions. An unfamiliar word search can open an editable Noor lookup draft without sending it automatically or changing class notes.
- Ollama 0.40.13 was downloaded from the official vendor archive, installed under the ignored project-local runtime folder, and its app signature was successfully verified outside the filesystem sandbox. The service detected the Apple M5 Pro Metal GPU. Qwen 3.5 9B is the initial candidate; it is not established as the best Arabic model.
- `start-local.command` / `pnpm local` build and launch the personal beta. The launcher reuses an existing local Ollama service or starts the bundled runtime and checks model availability. `.env` selects local mode and contains no required cloud key.
- The 7.6 GB `qwen3.5:9b` download completed and the launcher successfully started the built app. Live requests returned local model responses; browser sending, reload persistence and the reference-guide panel were checked without console errors. 62 automated tests and the production build passed.
- Five real local responses are recorded in [local-model-evaluation-2026-11-02.json](local-model-evaluation-2026-11-02.json). With concise context they took 2.7–4.8 seconds on the warmed runtime. Dictionary non-access was admitted and personal endings were explained correctly, but command examples, ambiguity handling and conversational assumptions still had errors. This is not a linguistic quality pass. A reasoning-mode probe exhausted its 2,000-token output budget without a final response and was not enabled.
- The canonical tutor reference guide, saved notes, selected vocabulary, recent recall evidence and matching grammar are now supplied at runtime. Full dictionary OCR and textbook ingestion remain absent. The first JSON-heavy context performed poorly; concise reference text improved grounding without establishing reliable freeform grammar teaching.
- The subsequent efficiency pass adds focused grammar rows/examples, compact source references, a conservative full-input budget, server-side cancellation and one-at-a-time local generation. 100 software checks and the production build pass; seven live replies and cancellation/retry checks completed. [Actual evidence](ai-evaluation.md) still shows Arabic teaching failures. Smaller prompts and successful local inference do not close that quality gate.

## Immediate remaining work

1. Improve the model's Arabic reliability before trusting generated grammar corrections. Compare a stronger local candidate on the same prompts and fresh class examples; memory capacity alone is not evidence of quality. No OpenAI key is needed for the current local path.
2. Keep exact form drills grounded in the authored tables. Broaden live evaluation to corrections, novel examples, ambiguity and longer context; the initial five responses do not establish a validated tutor or a B2 outcome.
3. Add the learner's next class pack. Full textbook OCR is not a prerequisite for a personal beta.
4. For phone/private-link access: select hosting, configure HTTPS, authenticated access and server-side secret/spend controls, then address per-user persistence. Current server is loopback-only and rejects nonlocal hosts/origins; simply deploying it is insufficient. No private-link launch is complete yet.

## Dictionary API findings

- [Oxford supported languages](https://developer.oxforddictionaries.com/documentation/languages) explicitly lists Arabic→English translation/search-translation support. Arabic entries, lemmas and inflections are not listed as available endpoints. This is a credible bilingual lookup candidate, not a complete Arabic conjugation service. A live key/result and applicable plan terms have not been tested.
- [Lexicala documentation](https://api.lexicala.com/documentation/) includes Arabic lexical search and morphology-related parameters; registration/key is required. Arabic→English is not listed as a Global bilingual pair in its language table (Arabic Global target is German; MultiGloss differs). Confirm exact resource coverage and use terms before selecting it for this app.
- [KalimaLab documentation](https://kalimalab.com/docs) advertises MSA/classical vocabulary, English glosses and morphology. [Pricing](https://kalimalab.com/pricing) lists a free 500-DP/day tier (not 500 full entries: a full entry costs 20 DP). The same page says morphology/diacritization and related NLP require a Phase 3 deployment. No authenticated response or linguistic quality was tested. It is a candidate for a bounded trial, not a verified replacement for reviewed verb tables.
- [Kaikki/Wiktionary](https://kaikki.org/dictionary/Arabic/index.html) remains an open-data alternative for a locally indexed lexical service, with source/licence/review work. It is a dataset route, not an already-connected hosted API in this app.

Recommendation: activate local inference first. Add on-demand sourced lookup through a provider adapter after a small comparison on the same class words. Keep each user's saved learning collection separate from the general dictionary; no provider should be described as containing literally all words or supplying a validated B2 curriculum. The new Noor lookup shortcut is AI explanation, not a connected dictionary API.
