# Implementation journey

Version control began with a complete, present-day snapshot of the implemented app. Earlier work was not recorded as individual commits; these milestones describe the verified implementation, not reconstructed Git history.

- Established an adult fuṣḥā learning prototype with source-aware vocabulary, Arabic normalization and separate content/recall progress.
- Added individual approval for imported suggestions, import reconciliation and migration/recovery safeguards. Personal source snapshots remain local and ignored.
- Built contextual written tutoring, editable class notes and separately configured speech services. Sonnet supplies text conversation and feedback.
- Added canonical verb/pronoun exercises, adaptive daily practice and authored Book 2 review rounds. These are bounded starting sets, not complete textbook or B2 coverage.
- Built a separate Gemini live conversation with the original princess animated through Anam, followed by Sonnet transcript review. The animation is streamed video, not a locally editable 3D model.
- Simplified navigation to Practice, Words, Chat and Live, with Grammar inside Practice and Settings as a utility.

## Initial commit sequence

1. `Record implemented Arabic Companion baseline`: coherent implementation as it existed when Git was initialized.
2. Cleanup: remove unreachable Home/procedural-bird components and their unused Three.js dependency; correct current navigation and character documentation.
3. Global word library: browse/search pending and accepted words across sources, reveal later results with Show more, and individually save personal flashcards for global recall practice. Source grouping remains internal; choosing cards does not change class context.

## Later feature milestones

- `af63475`: persistent dark mode.
- `3896813`: connect the library to daily word review, Chat and Live; add dated recall, full-backup merging with conflict choices and recovery copies, and a tested shared-store foundation. Regular authentication and publication remain deferred by the learner. The next access target is phone-browser use with regular app sign-in, with a native app later; no ChatGPT login is part of the active app.

The shared-data change passed 309 tests and local/hosted-artifact builds. Isolated browser checks covered full-backup import, conflict selection without doubled review counts, reload persistence, Book 1 card practice and a staged conversation handoff. The phone-sized layout had no horizontal overflow. Existing learner words and practice were preserved; no account or hosted sync was activated.

Commits use the repository-only author `Codex <codex@local.invalid>` for actual agent-made work, with current timestamps. No historical dates or authorship were invented. No push is authorized by this work.

## Privacy and release boundary

Credentials, private Notion captures, learner backups, local evaluation/report artifacts, downloaded books and recorded media are ignored. The example environment file contains placeholders only. Current noncredential personal-source locators remain in existing provenance metadata; review those locators and all source-content rights before a public release. A local commit is not a public-release clearance.
