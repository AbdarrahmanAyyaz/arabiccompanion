# Vision review · 2026-11-05

The direction matches [the vision](../vision.md). The immediate priority is reinforcing **Book 2** material inside the existing **Practice / Grammar** experience. Conversation and the character support that work. The full B2 curriculum remains to be delivered.

## Confirmed priorities

- The learner is currently in Book 2, with vocabulary stored in Notion. This overrides an inferred focus from the newest edited heading.
- Flexible visits, sometimes only a few minutes; no daily time quota or forced complete lesson.
- Explain unfamiliar language in conversation only when asked. Graded practice still needs concise answer feedback; fuller explanations remain optional.
- Use four primary tabs: Practice, Words, Chat and Live. Grammar and vocabulary exercises belong inside Practice; Words is the vocabulary library. Settings remains a utility gear. No new Journey or standalone curriculum page.

## Delivered baseline and current work

- [Grammar](../src/pages/Verbs.jsx) now includes 30 authored, AI-reviewed Book 2 questions across seven topics, alongside the existing verb/pronoun reference and graded sessions. Practice links directly to Book 2 review. Four-question rounds retain the topic, choices, feedback and place after reload, and revisit missed patterns. The original [daily practice](../src/daily-practice.js) keeps its existing four checks and outcomes.
- The [Notion import](../data/private/notion-sync-2026-11-05/README.md) brought the saved total to 1,741 entries. Pending imports are not established knowledge. Use a small linguistically reviewed subset of the [fresh Book 2 source](../data/private/notion-recent-review-2026-11-05/fresh-page.md); the learner chooses familiarity rather than certifying the entire library.
- Gemini Live/Zephyr, the Anam princess and Sonnet tutoring are established. [AV checks](live-princess-avatar.md) verified synthetic-clip playback, interruption, resume and cleanup. The [new support policy](../tutor-support.mjs) targets slower speech and simpler turns; real-response validation is separate from grammar acceptance.

The integrated 294-test suite and production build pass. A second agent independently reviewed all 30 Arabic questions, including case endings, qualified grammar rules and unambiguous choices. In isolated browser data, a wrong/correct/skipped/correct round completed as 2/4, resumed mid-feedback after reload and retained the existing verb/pronoun screens. This establishes this slice's behavior, not language proficiency.

The frontend review separated Chat and Talk live, made class context collapsible, preserved unsent chat/notes across routes, and fixed mixed Arabic/English paragraph rendering. Two synthetic Sonnet turns checked ordinary conversation without unsolicited explanations and requested word help. A 12-word regular-chat read-aloud sample lasted 8.72 seconds, about 83 words/minute; the native Live speech-rate target has not been measured. Phone-layout checks are recorded separately from a physical microphone test.

## Acceptance for the Book 2 slice

1. **Easy entry:** Show Book 2 and its selected topic clearly in Practice/Grammar, with one primary Start review action. A short round should be useful within a few minutes, support stopping/resuming and require no voice call or mass approval of imports.
2. **Clear questions:** Present one item at a time using reviewed class vocabulary. Specify the required person, gender, number or construction. Hide the answer until Check or Skip; define accepted variants and vowel-mark treatment.
3. **Useful feedback:** Show the canonical answer and one brief reason after checking. Offer fuller explanation when requested. Distinguish recognition, supported recall and independent production.
4. **Targeted strengthening:** Record each real outcome once, including skips. Revisit actual missed targets while rotating other material; use fresh examples of the same rule where practical. Imported notes must not manufacture learner mistakes.
5. **Persistence:** Retain the selected topic, unfinished round and outcomes after reload. Preserve existing words, approvals, conversations and practice history; old saves must continue to load.

Completion gate: finish a short round, miss one target, reload/resume, and see that target appropriately revisited without duplicate grading or lost prior data.

## Source-quality gates and scope

Book 2 is active by the learner’s confirmation. The latest substantive Notion addition, Book 1 Lesson 13 “The Home,” is reference history rather than the default active class. The page says photo-transcribed “Verified Book 1” supersedes memory-based Lessons 6–11; retain that distinction without treating the label as independent linguistic certification. Its “Brandon wrote” error log is third-party material, never this learner’s mistake history.

Check canonical fuṣḥā forms and qualify source generalizations before grading. Label authored exercises as authored practice, not textbook quotations.

After this slice is useful, connect selected targets to live conversation and save a confirmed review target afterward. Dated vocabulary review and a four-skill curriculum can follow. Book completion, counts and self-selected support levels do not establish B2 proficiency.
