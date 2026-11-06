# Arabic Companion specialist team

Established 2026-11-02. These are specialist subagents for this chat, with bounded tasks and follow-up assignments; they are not background services.

| Specialist | Ownership | Initial deliverable |
| --- | --- | --- |
| `fusha_specialist` | Fuṣḥā correctness, senses and forms, natural usage, linguistic review criteria, adult curriculum quality | [Fuṣḥā review](fusha-review.md) |
| `project_manager` | Scope, dependencies, priorities, acceptance criteria, built vs planned status | [Project plan](project-plan.md) |
| `frontend_ai_engineer` | Learner flows, lesson selection across screens, tutor context and replies, preview/live distinctions, accessibility | [Frontend and AI review](frontend-ai-review.md) |
| `storage_normalization` | Content schema, Unicode handling, search vs identity, imports, provenance, migrations, learner progress | [Storage and normalization review](storage-normalization-review.md) |

The main agent coordinates their work and reconciles recommendations. The session permits three subagents to run concurrently; additional work runs as a slot becomes available.

All four initial reviews are complete. No app implementation or learner-data changes were made during this team setup.

## Working agreement

- Initial assignments are reviews and planning. App code changes require a concrete implementation task within the user's authorized scope.
- Keep source text, reviewed teaching content, and learner progress separate.
- Linguistic judgments from an AI specialist remain AI review; label human validation separately.
- Preserve both vowelled display text and distinct lexical senses. Search normalization must not become the identity of a word.
- Preserve source and review evidence. Finding a scan does not mean OCR, vocabulary extraction, or teaching review is complete.
- Use one shared reviewed lesson selection across vocabulary, practice, and tutor context.
- Distinguish a passing automated check, manual app check, and live-model evaluation; each supports a different claim.
- Do not claim ongoing Notion sync, complete book ingestion, verified live tutoring, or assessed B2 proficiency until implemented and checked.

## Next milestone

One reviewed class-vocabulary set imports repeatably, survives reload without losing records or progress, remains searchable without merging homographs, and supplies the same selected lesson to Words, Practice, and Talk.

Read the specialist reports together before selecting the implementation sequence. Current reviews do not implement this milestone.

## Coordinated implementation order

1. Storage and normalization: preserve saved records and recovery data, separate search keys from lexical identity, and preserve hamza when hiding vowel marks. Add regression cases for the confirmed failures.
2. Fuṣḥā and storage: specify one reviewed class set with stable sense/form IDs, provenance, and separate learner progress. Prove repeat imports preserve content and progress.
3. Frontend and AI: use that selected set across screens, reach later entries in practice and tutor context, and make failed chat turns retry without duplication.
4. Fuṣḥā and frontend/AI: repair and evaluate preview lookup/negation cases, then evaluate live tutoring separately when configured. Keep linguistic uncertainty visible.
5. Project management and main agent: check acceptance evidence and the complete select → search → practice → Talk → reload flow before expanding the corpus.

The existing eight tests passed in the specialists' checks, but they do not cover all newly identified failures. Full dictionary OCR is a separate pilot, not a prerequisite for repairing the current class-vocabulary flow.
