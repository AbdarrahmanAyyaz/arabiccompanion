import React, { useEffect, useState } from "react";
import { selectPracticeWords } from "../content.js";
import { PageTitle, Button } from "../components/ui.jsx";
import { Icon } from "../icons.jsx";
import { DailyPractice } from "../components/DailyPractice.jsx";
import { ReviewLength } from "../components/ReviewLength.jsx";
import { VerbStudySection } from "../components/VerbStudySection.jsx";
import { matchesWordStudy } from "../word-organization.js";
import { reviewCardCount, wordReviewInProgress } from "../word-review.js";

function focusVerbStudy() {
  const section = document.getElementById("verb-study");
  section?.scrollIntoView({ block: "start" });
  section?.focus({ preventScroll: true });
}

export function Practice(props) {
  const { requestedVerb, consumeVerbRequest } = props;
  const previousRound =
    props.data.wordReview?.origin === "practice" ? props.data.wordReview : null;
  const [book, setBook] = useState(previousRound?.scope.group ?? "all");
  const [limit, setLimit] = useState(previousRound?.limit ?? 3);
  useEffect(() => {
    if (!requestedVerb) return;
    const frame = requestAnimationFrame(() => {
      focusVerbStudy();
      consumeVerbRequest();
    });
    return () => cancelAnimationFrame(frame);
  }, [requestedVerb, consumeVerbRequest]);
  const available = props.data.words.filter(
    (word) =>
      !word.study.archived && matchesWordStudy(word.study, { group: book }),
  ).length;
  const count = reviewCardCount(limit, available);
  const resuming = wordReviewInProgress(props.data.wordReview);
  const startReview = () =>
    props.startWordReview({ scope: { group: book }, limit });
  function practiceConversation() {
    const words = selectPracticeWords(props.data, Math.min(count, 10), {
      all: true,
      book,
    });
    props.requestCoaching(
      `Help me use these saved words in a short fuṣḥā conversation: ${words.map((w) => `${w.arabic} (${w.english})`).join("; ")}. Start with one short question and wait for my answer. Explain unfamiliar words only when I ask.`,
    );
  }
  return (
    <>
      <PageTitle
        title="Practice today."
        description="Practice verb forms, review your flashcards, or work on a class grammar pattern."
      >
        <Button onClick={focusVerbStudy}>Practice verb conjugations</Button>
        <Button
          variant="secondary"
          disabled={!resuming && props.studyLoading}
          onClick={resuming ? () => props.navigate("review") : startReview}
        >
          {resuming
            ? "Resume word review"
            : count
              ? `Review ${count.toLocaleString()} ${count === 1 ? "word" : "words"}`
              : "Open word review"}
        </Button>
        <Button variant="secondary" onClick={() => props.openGrammar()}>
          {props.data.book2Practice && !props.data.book2Practice.completedAt
            ? "Continue Book 2 grammar"
            : "Book 2 grammar review"}
        </Button>
      </PageTitle>
      <section
        className="daily-library-plan"
        aria-label="Today's vocabulary and grammar plan"
      >
        <h2>Your everyday review</h2>
        <p>
          Start with words due for another look and new flashcards. Then
          strengthen a class grammar pattern.
        </p>
        <details>
          <summary>Practice options</summary>
          <label htmlFor="daily-word-scope">Words to review</label>
          <select
            id="daily-word-scope"
            value={book}
            onChange={(e) => setBook(e.target.value)}
          >
            <option value="all">Mixed · all my flashcards</option>
            <option value="book1">Book 1 flashcards</option>
            <option value="book2">Book 2 flashcards</option>
          </select>
          <ReviewLength
            value={limit}
            available={available}
            onChange={setLimit}
            disabled={props.studyLoading}
          />
          <Button
            variant="secondary"
            disabled={props.studyLoading || !count}
            onClick={startReview}
          >
            {resuming ? "Start a new word round" : "Start review"}
          </Button>
        </details>
        {!count && (
          <p>
            No flashcards in this selection yet. Find a word in Words and choose
            Make flashcard.
          </p>
        )}
        {props.requestCoaching && (
          <button
            className="text-link"
            disabled={!count}
            onClick={practiceConversation}
          >
            Use today’s words with Noor <Icon name="arrow" />
          </button>
        )}
      </section>
      <VerbStudySection
        initialVerb={requestedVerb}
        data={props.data}
        update={props.update}
        speak={props.speak}
      />
      <DailyPractice
        data={props.data}
        update={props.update}
        speak={props.speak}
        onTalk={props.requestCoaching}
      />
    </>
  );
}
