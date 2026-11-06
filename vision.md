# Arabic Companion — Product Vision

## Vision

Arabic Companion helps adults build confidence in fuṣḥā Arabic through a welcoming AI companion, personalized daily practice, and a structured journey from beginner through at least B2.

A learner should be able to open the app and immediately continue a lesson, review what they are learning, or have an enjoyable Arabic conversation. A five-minute visit should be useful; a longer visit should support deeper learning.

The defining experience is a companion that understands the learner's current studies, vocabulary, goals, and previous practice, and helps them use that knowledge in conversation.

## Audience and language focus

- Adults learning Arabic, including learners attending classes or following textbooks independently.
- Learners who can already read Arabic script. Alphabet instruction is outside the initial scope.
- Fuṣḥā is the core language of instruction and conversation.
- Everyday communication is central. Quranic and Islamic-text comprehension is an additional learning goal, with register and source context made clear.
- The initial product is a responsive web app. A native mobile app follows once the core experience is validated.

## Product principles

1. **Make the next action obvious.** Learners should immediately understand how to learn, review, or talk.
2. **Connect practice to real learning.** Class notes, current chapters, and personal vocabulary should shape the experience.
3. **Build confidence through use.** Give learners repeated opportunities to understand and produce Arabic.
4. **Make returning easy.** Preserve context and provide useful sessions without requiring a lengthy setup each time.
5. **Keep the experience adult and welcoming.** Encourage progress with warmth, personality, and thoughtful design.
6. **Measure demonstrated ability.** Lesson completion and proficiency are separate signals.
7. **Keep explanations accurate.** Distinguish contextual meanings, grammatical forms, registers, and uncertainty.

## Three core experiences

### Learn through guided practice

A structured progression through A1, A2, B1, and B2, adapted for learners who already read the script. Deliver this through useful daily sessions, class material and conversation; a separate Journey page is not part of the current product.

- Combine listening, speaking, reading, and writing.
- Introduce vocabulary and grammar in useful situations.
- Revisit earlier material as difficulty increases.
- Save the learner's place and make resuming effortless.
- Use placement and skill assessments to support learners entering at different levels.
- Advance based on evidence of understanding and production, with review available whenever needed.

### Practice today

A short, personalized practice session built from the learner's recent studies and review needs.

- Review class vocabulary and current lesson material.
- Revisit recurring mistakes and words due for recall.
- Mix recognition with active production, listening, and sentence building.
- Adapt session length to the learner's available time.
- Offer an easy way to focus on a specific chapter, topic, or word list.

### Talk with my companion

A warm, animated AI character with a consistent personality, available through both voice and text.

- Support open conversation and guided role-play.
- Adjust vocabulary, sentence complexity, pace, and support to the learner.
- Practice situations such as introductions, shopping, travel, work, and daily life.
- Respond naturally to requests such as “Practice what we covered in class.”
- Explain unfamiliar language without losing the conversation.
- Turn useful new words and recurring mistakes into review material.

## The AI companion

The character should feel friendly, patient, expressive, and enjoyable to return to. Its personality should be consistent and appropriate for adults.

Animation should communicate states such as listening, thinking, speaking, and encouragement. It should support the conversation without competing with the learning interface.

Noor's approved direction is an original, clearly adult Arab princess: warm, elegant and playful, with a polished 3D animated-film appearance. The approved visual reference uses dark wavy hair, a modest sage and gold gown and a small gold tiara. Speaking animation must follow actual audio playback and stop with the voice. A streamed image-driven avatar is a practical candidate for this appearance; a native rotatable 3D version would need a mesh and facial rig. Artwork or volume-driven jaw motion alone does not fulfill the animation requirement. The approved concept is a visual reference, not proof of a finished moving character.

### Live conversation

Keep a separate full-screen live conversation alongside written chat. Starting is explicit; after that, microphone turn-taking is hands-free and the learner can interrupt Noor naturally. Provide mute, captions and end-call controls, without requiring Listen/Stop for every response.

The learner approved Gemini Live for real-time conversation and the bright, playful adult feminine voice audition. Sonnet remains the written tutor and gives optional/retryable written feedback after the conversation. Keep the conversation flowing rather than grading each turn. Speech recognition text is evidence of a transcript, not a pronunciation assessment.

Keep live calls separate from written-chat history. Retain bounded text transcripts and feedback in the browser, excluding raw audio and session credentials. Never turn a call's duration or completion into a vocabulary score or proficiency label.

### Learner context

With the learner's permission, the tutor can draw on:

- Imported class notes, vocabulary lists, and selected Notion material.
- Current textbook, chapter, lesson, and learning goals.
- Previous practice, saved words, and recurring mistakes.
- Demonstrated strengths, review needs, and preferred explanation settings.

Each learner has their own context. Imported notes and conversation history must remain isolated between users. Learners should be able to inspect, correct, and remove remembered information.

Keep source references and import dates so the tutor can distinguish actual lesson material from its own suggestions. Do not imply an ongoing Notion sync unless one has been implemented.

### Vocabulary and mastery

Track learning evidence separately:

- Introduced or encountered.
- Recognized in context.
- Recalled with support.
- Used independently.
- Due for review.

A word appearing in a class note does not establish mastery. Related inflections and root families should remain connected while retaining their individual meanings and usage.

### Corrections and English support

Proposed defaults for the prototype:

- Arabic first, with translations and short English explanations available on tap.
- Adjustable vowel marks and audio playback.
- Preserve conversational flow; give brief feedback after the learner's turn.
- Offer more frequent correction as an optional setting.
- Prioritize important or recurring errors.
- Gradually reduce support as the learner demonstrates greater independence.

These defaults should be validated through use.

## Curriculum and source material

The books primarily serve as reference data for vocabulary, grammar, progression, lesson context, and practice generation.

The two identified reference series are:

- **Silsilat al-Lisān — سلسلة اللسان:** preparatory, beginner, intermediate, and advanced volumes, plus the preparatory workbook.
- **Miftāḥ al-ʿArabiyya — مفتاح العربية:** foundations and paired speaking/listening and reading/writing books through B2.

Miftāḥ's explicit level structure makes it a candidate reference for the beginner-to-B2 progression. Lisān can provide complementary topic and lesson context. The final curriculum mapping remains to be designed and validated.

Preserve book, edition, chapter, and page references when processing content. Validate Arabic extraction, vowel marks, tables, and exercises before using them for teaching.

Book discovery is incomplete as an ingestion and licensing workflow: download links and digital-store listings have been found, but complete, verified, licensed copies of both series are not yet in the project. A sample or collection listing must not be treated as a verified full book.

For a product used by other learners, establish appropriate rights before storing, adapting, or distributing source content. Personal ebook purchases and third-party availability do not establish product licensing.

## What reaching B2 means for this product

The product should support a credible path toward B2 across listening, speaking, reading, and writing.

Build an explicit mapping from learning objectives to lessons, practice, and assessments. Use evidence from unfamiliar tasks as well as rehearsed material. Keep skill-specific progress visible so strength in one area does not conceal gaps in another.

Finishing a book, maintaining a streak, or collecting points must not automatically award a B2 proficiency label. The app should communicate assessment limits clearly and avoid guaranteeing a proficiency outcome.

## Visual and interaction direction

**Minimalist Apple-like clarity with subtle Disney-inspired magic.**

- Calm layouts, generous spacing, readable typography, and a restrained palette.
- Excellent Arabic typography, right-to-left layout, and mixed Arabic/English rendering.
- A charming original animated companion and selective illustration.
- Smooth, purposeful transitions and small celebrations.
- Clear hierarchy, accessible controls, and comfortable touch targets.
- Responsive layouts that work well on both phones and computers.
- Reduced-motion support and a fully usable text-based experience.

The home screen should make Practice today, Talk with Noor, and Add learning material immediately discoverable. Keep explanations and advanced controls close to the moment they are useful.

Avoid crowded dashboards, excessive gamification, constant animation, and visual treatments that make the experience feel aimed at children. Exact typography, palette, character design, and naming remain open design decisions.

## First prototype

Demonstrate one complete, coherent learning loop:

1. Open the home screen and immediately understand the three core actions.
2. Select or import a small, reviewed set of class vocabulary.
3. Complete a short practice session using those words.
4. Start a voice or text conversation with the animated companion.
5. Practice the selected material in a natural context.
6. Receive concise feedback and save useful words.
7. Return later and resume with learning context and progress preserved.

Use a bounded, reviewed set for graded drills. The live tutor can explain any fuṣḥā word or topic using its knowledge; saved vocabulary and optional book references personalize teaching without limiting it. Clearly identify any simulated behavior; a scripted interaction does not count as a working AI tutor.

The first prototype does not need the entire B2 curriculum, but its content and progress model should accommodate that progression.

## Success criteria

The prototype succeeds when:

- A new learner can start learning, reviewing, or talking without assistance.
- The tutor demonstrably uses the selected class context accurately.
- A short session provides useful practice.
- Voice and text interactions are understandable and easy to control.
- Feedback is accurate, supportive, and actionable.
- Progress and review needs persist correctly.
- Learners want to return for both practice and conversation.

The longer-term product succeeds through retention of learned material, greater independence in Arabic conversation, sustained voluntary practice, and measurable improvement across all four skills.

## Initial boundaries

Outside the first release:

- Alphabet instruction.
- Native mobile applications.
- A dialect-first curriculum.
- Formal proficiency certification.
- A requirement to complete every book before the core experience is usable.
- Unlicensed redistribution of complete textbooks.

## Decisions still to make

- Final character rig, speech provider, voice and detailed personality; the companion is named Noor, with an original 3D prototype.
- Final curriculum map and level-assessment criteria.
- Content licensing and acquisition approach.
- Production speech, storage, authentication, and hosting architecture; Sonnet currently provides tutoring through the local web app.
- Supported import formats and whether ongoing Notion synchronization is needed.
- Conversation-memory retention and user controls.
- Business model and access limits.

Resolve these through focused prototypes and implementation decisions while preserving the core promise: an easy, appealing place to learn Arabic, practice daily, and talk with a companion that understands the learner's studies.
