# Arabic Companion

A responsive Arabic learning prototype for adults: class-aware conversation, daily vocabulary practice, and an emerging path toward B2. See [vision.md](vision.md) for the product direction.

## Run locally

Requires Node.js 22.12+ (or 24+) and pnpm.

```sh
pnpm install
pnpm dev
```

Open http://localhost:5173. The server listens on loopback only. For a built preview, run `pnpm build`, then `pnpm preview`.

Double-click `start-local.command`, or run `pnpm local`, to build and serve the app. The launcher honors the selected provider in `.env`; it starts Ollama only when `AI_PROVIDER=ollama`. Keep its terminal window open while practicing.

## Connect Sonnet (selected tutor)

The current setup selects Claude Sonnet 5.5. Open **Settings → Noor’s tutor**, enter your existing Anthropic API key in the private field, and click **Connect Sonnet**. If your key requires a workspace ID, expand **Workspace settings**. The app verifies model access before saving the connection; a failed check leaves the previous configuration intact. Successful setup takes effect immediately, without restarting the server.

For a fresh checkout, copy `.env.example` to `.env` before starting. Alternatively, configure `AI_PROVIDER=anthropic`, `ANTHROPIC_MODEL=claude-sonnet-5-5`, `ANTHROPIC_API_KEY`, and optional `ANTHROPIC_WORKSPACE_ID` directly in the server's `.env`, then restart. Never paste credentials in chat or frontend code. The Settings form saves the key in this project's ignored `.env` with owner-only file permissions. It is excluded from browser learning storage and data exports.

Sonnet receives bounded conversation and relevant learning context through Anthropic's [Messages API](https://platform.claude.com/docs/en/api/messages/create). This uses the paid Anthropic API. Connection checks verify model access; actual responses still need linguistic review. Speech is a separate service, configured independently below.

## Voice and the live character

Settings includes a private Gemini voice field. Both current `AQ.` authorization-key formatting and standard key formatting can reach Google's verification; the app does not decide whether a credential is valid from its prefix. Connecting saves `VOICE_PROVIDER=gemini` and a separate server-only `GEMINI_API_KEY`, verifies both speech models, and takes effect immediately. The defaults are `gemini-3.8-flash-tts`, `gemini-3.5-transcribe`, and the Sulafat prebuilt voice. This uses Google's paid API. Model-access checks do not establish available credits, pronunciation quality, or transcription accuracy.

Without a configured dedicated service, voice uses the browser and is labelled accordingly. Gemini failures stay explicit. Microphone recordings are limited to one minute, sent for verbatim transcription, and returned as an editable draft; they never auto-send or score pronunciation. Audio and keys stay out of learning-data exports.

The earlier procedural bird prototype has been retired. The current original princess uses Anam streamed animation, not a downloadable facial rig. See [advanced avatar research and synchronization limits](research/voice-avatar-options.md).

### Separate live conversations

`#live` opens a separate full-screen conversation, with explicit microphone start, native Gemini turn-taking/interruption, mute, captions and end controls. `gemini-3.8-live` and the approved bright Zephyr voice use the existing server-only Gemini key. The browser receives a single-use constrained token that must start within one minute and expires within ten minutes; the permanent API key stays server-side. Audio input is PCM16k; output is scheduled PCM24k on the actual AudioContext clock. Interruption immediately flushes queued audio. No microphone is opened just by viewing the page.

Sonnet remains the text tutor and reviews the automatic transcript after the call. Up to eight finalized learner conversations are retained as text-only records under `liveSessions`; calls do not modify chat, vocabulary or grammar scores. Long reviews use an explicitly shortened transcript. Audio and ephemeral tokens are never stored in learning data. Actual microphone/echo-cancellation quality still needs a user-led call; synthetic transport tests do not establish that quality.

The approved original adult Arab-princess appearance is in [the design reference](research/design/noor-live-desktop-concept.png), with [a production character brief](research/noor-princess-character-brief.md). Anam can supply a live talking video character with an animated-film appearance; this is a streamed video, not an editable 3D rig. Until an avatar is created, selected and actually streaming, the UI labels the artwork as a preview.

### Set up animated Noor with Anam

Open **Settings → Noor’s animated character**, paste an Anam API key in the private field, and choose **Connect Anam**. The connection checks avatar metadata without starting a stream or uploading an image, then saves the key in the ignored, owner-only `.env`; it preserves Gemini and Sonnet settings and takes effect immediately. Keys and session tokens stay out of browser learning storage and exports. Creating an Anam account and accepting its terms remain user actions.

Choose **Load my Anam avatars**, select a character, and click **Use selected avatar**. Alternatively, expand **Create animated Noor from an image**, choose **Prepare approved design** or an image file, and review the preview. Preparing the design happens locally; only **Create animated Noor** sends the image to Anam and then selects the returned avatar. If creation times out, check the existing avatar list before trying again; the app never automatically repeats uploads.

The default preserve mode needs an opaque, static, 8-bit RGB/RGBA PNG of exactly 1152 × 1152 pixels, without EXIF metadata, up to 4.5 MB. **Allow Anam to adjust this image for animation** explicitly enables its automatic processing, which can change appearance. Anam stores uploaded custom-avatar assets; disabling call recordings does not delete the source character image. Human-like facial compatibility and available creation capacity still apply. See [Anam’s image requirements](https://anam.ai/docs/personas/avatars/custom-avatars).

In **Live conversation**, choose **Animated Noor** and start the call. Gemini remains the voice and conversation engine; Anam receives its generated PCM24k speech and returns synchronized audio/video. The app requests a config-bound token valid for one start within two minutes, disables Anam recordings and transcripts, and defaults to a three-minute animated call. Anam account limits and usage apply separately from Gemini billing. **Voice-only** is an explicit alternative; avatar failures never silently switch modes. Recorded Anam output has been inspected for character appearance, mouth/head movement and interruption behavior. This does not establish phoneme-perfect alignment; physical microphone and echo-cancellation quality still require a user-led call.

For server configuration, use `ANAM_API_KEY`, `ANAM_AVATAR_ID`, and `ANAM_AVATAR_MODEL=cara-4.1-express`. Optional `ANAM_MAX_SESSION_SECONDS` accepts 30–600 seconds and defaults to 180; the service plan may enforce a lower limit. Manual `.env` edits require a restart. The integration uses `POST /api/connection/anam`, avatar metadata/list/select/create routes under `/api/avatar/`, and `POST /api/avatar/session`; permanent credentials are sent only from the server to Anam.

## Included

- A Practice landing page, guided daily practice, word recall, conversation, searchable vocabulary, and preferences, including persistent dark mode. Legacy Home and Journey links return to Practice.
- An original companion, Noor, with a separate animated live-conversation screen and reduced-motion support.
- Twelve AI-reviewed starter entries adapted from learning notes, with lemmas, forms, usage notes, and per-entry sources. AI review is distinguished from human verification.
- The everyday plan starts with saved flashcards and Book 2 grammar. Choose Book 1, Book 2, the Class word list, or mixed vocabulary, then review 3, 10, 25, 50, or all matching cards. Words supports the same round lengths for a filtered lesson, topic, or word type. A conversation prompt carries selected words into Chat. The pronoun and verb warm-up resumes where you left off.
- Flashcard recall schedules another look after 10 minutes for a missed item and 1/3/7/14/30 days for successive remembered answers. Due and new cards come first; optional longer rounds can revisit other saved cards. This is a simple review policy, not a validated proficiency or memory assessment.
- Chat and Live can use accepted flashcards and actual review evidence across the whole library. Pending notes remain unverified context, and imported entries never establish familiarity or mastery. After-call feedback targets one supported strength and one useful correction, with an action to save a word or pattern for review.
- Grammar includes four-question rounds with guides for prepositions, nouns in the genitive, time expressions, and connectors. Rounds save your place and prioritize missed patterns. Practice includes twelve full past and indicative present verb tables, with typed or multiple choice drills, plus independent pronouns and a private class reference. Grammar attempts are stored separately from vocabulary recall. See [curriculum evidence and limits](research/verb-curriculum.md) and [vision review](research/vision-review.md).
- Four primary tabs: Practice, Words, Chat and Live. Grammar and vocabulary exercises sit within Practice; Words searches the entire saved library, including imported suggestions. Choose Make flashcard on an individual visible word/meaning to save it for personal practice; flashcard review draws from all accepted cards without a collection selector. Settings uses a utility gear. Written chat keeps context in an optional panel, preserves unsent chat/notes across routes in the current app session, and displays Arabic and English paragraphs with appropriate direction. Conversation defaults to shorter, simpler turns and explains unfamiliar words only when asked. Read-aloud uses deliberately slower learner pacing; generated speech rates still vary.
- Vocabulary JSON import with reconciled preview counts, stable identities, conflicts held for reconciliation, and pending entries individually chosen as personal flashcards before recall practice. [Downloadable example](public/vocabulary-import-example.json) and [pipeline documentation](research/vocabulary-pipeline.md).
- Separate content and learner recall progress, manual word additions, editable class context, rotating practice selection, and browser-local progress.
- Optional dedicated Gemini speech and a labelled browser speech mode. Transcripts are reviewed before sending.
- Add material from pasted notes, a JPEG/PNG/WebP photo, vocabulary JSON, or the private Notion snapshot. Extracted candidates enter the existing import preview and review flow; they are not automatically approved.
- A guided conversation preview, explicitly labeled as sample replies.
- Claude Sonnet 5.5 through Anthropic, local AI through Ollama, optional OpenAI Responses, and an explicit guided-preview mode. A configured live service failure never silently switches to sample replies.

## Connect local AI

Install [Ollama](https://ollama.com/download), then download a local model and start the app:

```sh
ollama pull qwen3.5:9b
```

Set `AI_PROVIDER=ollama`, `OLLAMA_BASE_URL=http://127.0.0.1:11434`, and `OLLAMA_MODEL=qwen3.5:9b` in `.env`, then restart the app. With `pnpm dev`, start `ollama serve` separately if its background service is not already running. The project launcher can reuse or start its local Ollama installation. Its model cache is ignored by Git. The app checks the model is installed before enabling conversation. Its first reply can take longer while loading; generation has a two-minute timeout. Actual local checks found grammar and contextual mistakes in this initial 9B model; it is a conversational beta, not a trusted grammar authority. See [recorded responses](research/local-model-evaluation-2026-11-02.json).

Conversation text and class context go to the loopback Ollama service. Browser voice recognition is a separate speech service; it is not promised to run locally. Cloud-tagged Ollama models are not accepted for this local mode.

The integration follows Ollama's [native chat API](https://docs.ollama.com/api/chat) and [installed-model API](https://docs.ollama.com/api/tags). Non-streaming generation requests disable thinking output; only the assistant's content is displayed.

## Other conversation modes

Set `AI_PROVIDER=preview` for guided sample replies. To use cloud AI, select `AI_PROVIDER=openai`, configure `OPENAI_API_KEY` on the server, and restart. Optional `OPENAI_MODEL` defaults to `gpt-6-astra`. If `AI_PROVIDER` is absent, an existing API key selects OpenAI; otherwise the app uses preview. An explicitly selected but unavailable local or cloud provider never falls back to preview.

A local `.env` file is supported and ignored by Git. Never put API credentials in frontend code or share them in chat. The [OpenAI Responses API](https://developers.openai.com/api/docs/guides/text) receives bounded conversation and class context with `store: false`. The UI identifies local AI, cloud AI and preview separately.

Regular app authentication and deployment are explicitly deferred. There is no active sign-in or automatic cross-device sync. Phone-browser access is the next delivery target, followed later by a native app. The prepared account-store code is inactive and rejects unauthenticated access; it does not use ChatGPT sign-in. See [sync and mobile plan](docs/sync-and-mobile.md). Local progress is specific to the browser and device. Resetting in Settings clears the stored learner state.

Talk records the model for each conversation. Earlier unlabelled chat is backed up exactly and archived; it is excluded from new tutor requests. **New conversation** or a model change starts a separate conversation while preserving previous messages. Changing a vocabulary collection does not reset free conversation. Archives remain below Talk and in learning-data exports.

The local app reads private, manually captured sources under ignored `data/private/`. **Words → Add material → Notion notes** previews new entries from `notion-study-source.md` and its matching `.json` metadata file, alongside entries retained from the earlier capture. The library can use several lesson placements for one card. Roots and word types come from explicit source fields and exact matches to the class word list. These details are supplied at display time, so existing card IDs, approvals, and progress transfer in the usual learning backup. A fresh checkout can still import vocabulary JSON, pasted notes, or photos.

`scripts/build-notion-snapshot.mjs` rebuilds the original candidate snapshot for local tutoring from its captured Markdown and metadata. Refreshing the Notion capture is a manual step. Imported suggestions can be searched as soon as they are saved. Choose **Make flashcard** to include a word in review, then use the book, lesson, and type filters to build a focused round.

Run `node scripts/build-silsilat-vocabulary-update.mjs path/to/vocabulary.csv` to prepare an updated class word list. The local app loads the validated list from `data/private/silsilat-vocabulary-update.json` and keeps existing cards and ratings. Find the list by topic in **Words → Class word list**, or choose it in **Practice options**. The student generator uses the same update for its shareable vocabulary.

The local **Practice → Book 3 readings** section loads from `data/private/book3-dialogues.json`. Read or listen to the supplied passages, answer in Arabic, and reveal the model answers. The readings, their translations, and private vocabulary examples stay in the local source files.

Version 1 saves migrate with an exact local backup. Corrupt or unsupported saves stay preserved until explicit recovery; failed saves show persistent export/retry controls. Large dictionaries and raw OCR do not belong in localStorage. Stale-tab checks protect against older snapshots, although localStorage does not offer atomic multi-writer transactions. Settings supports full learning-backup import with a merge preview, explicit conflict choices, and a downloaded copy of the current browser state before replacement. Replaying a backup does not add its review counts again.

## Student pilot

Run `pnpm build:student` and upload `dist/student` to
[Netlify Drop](https://app.netlify.com/drop). The student build includes
class vocabulary, verb conjugations, and grammar practice. Students can add
words by hand or import vocabulary JSON. Progress, preferences, and vocabulary
additions are saved in their browser. The build uses device read-aloud voices
when available and needs only static hosting.

Refresh the private Notion capture, then run `pnpm vocabulary:student` to
regenerate the shareable Arabic, meanings, forms, roots, and lesson placements
from the class vocabulary sources. Review the generated vocabulary before
building the next release.

Upload future builds from the existing project's Deploys page to keep the same
URL for students. [Open the student pilot](https://arabic-review.netlify.app/)

## Validation

Run `node scripts/push-readiness.mjs` to check the branch diff, enforce the
project’s ignored file rules, and build temporary copies of the production and
student assets.
Add `--committed` to require a clean working tree and `--tests` to include the
existing suite.

The same command audits the local Notion capture for import problems, Book 1 and
Book 2 placement, and missing word types or roots. It reports the capture date
and page revision. Compare the reported revision with the source page in Notion
when deciding whether to refresh the capture. Edit
[the feature backlog](docs/feature-backlog.json) as priorities and next actions
change. The check highlights active items affected by changed files. Both reports
are advisory.

To run the same check automatically before a Git push, activate the repository
hook with `git config --local core.hooksPath .githooks`. It builds the checked out
commit. If Node is outside your shell path, set `arabiccompanion.node` in local
Git config to its absolute path. Set `arabiccompanion.pushTests true` in local Git
config to include the suite on every push.

```sh
pnpm check
pnpm build
```

Tests cover Arabic normalization, corrupt-state recovery, progress persistence, request validation, contextual prompting, preview honesty, provider selection, Anthropic request handling, cancellation, and verified private credential persistence. Browser validation should additionally cover lesson completion, review grading, vocabulary filtering, settings persistence, and conversation error states at desktop and mobile sizes.

Additional regression cases cover 1,000-record persistence, homograph identity, hamza/madda display, migration backups, idempotent imports, pending-content exclusion, relevant retrieval beyond index 40, and bounded UTF-8 tutor context. No credentialed live-model quality result is implied by these tests.

## Content and proficiency

Noor can explain any fuṣḥā word or topic using its language knowledge. Saved words, class notes, related Notion excerpts, practice results and authored grammar personalize coaching. A selected word list is not its coverage boundary. The [reference preferences](src/tutor-reference.js) are supplied only for source-specific questions; unavailable books do not drive ordinary conversation. Book-specific quotations/pages require actual excerpts. This is runtime context, not model training.

Local supplementary context starts at 2 KB and can expand to 12 KB for lexical comparisons; cloud tutoring starts with a 12 KB context allowance. Complete instructions plus history are capped at 15 KB of UTF-8 JSON locally and 64 KB for cloud providers. Optional context/history shorten before the latest message. These are conservative byte limits, not exact token counts or unlimited memory. Navigating away cancels requests; competing local generation is rejected. See [efficiency and linguistic evidence](research/ai-evaluation.md).

The [vision review](research/vision-review.md) preserves the product direction and focuses the next milestone on a complete five-minute class-pack loop: practice, conversation, correct feedback, checked save-to-review, and resume.

The initial lesson is original practice based on vocabulary notes; full copyrighted book pages are not bundled. Current book locations and licensing remain research inputs. Self-selecting a practice level is not a placement assessment or CEFR certification. Additional curriculum and evaluated assessment are needed to support a full B2 outcome.

The [dataset decision](research/dataset-decision.md) recommends reviewed class material first, with selected Wiktionary/Kaikki senses and direct Tatoeba sentence pairs for measured gaps. No external corpus or full Al-Bustan OCR has been imported into the learning library. Runtime context retrieval supplies relevant reviewed records to the tutor; it does not train model weights.
