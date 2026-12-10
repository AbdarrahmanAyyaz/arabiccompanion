import React, { useState } from "react";
import { Button, Completion, PageTitle } from "../components/ui.jsx";
import { ReviewCard } from "../components/ReviewCard.jsx";
import { defaultWordScope, wordStudyLabel } from "../word-organization.js";
import {
  canUndoWordReview,
  rateWordReview,
  undoWordReview,
} from "../word-review.js";

export function WordReview({
  data,
  navigate,
  requestCoaching,
  setWordScope,
  speak,
  startWordReview,
  update,
}) {
  const [revealedCard, setRevealedCard] = useState(null);
  const round = data.wordReview;
  const origin = round?.origin ?? "practice";
  const exit = () => {
    if (origin === "words")
      setWordScope({ ...defaultWordScope, ...round.scope });
    navigate(origin);
  };
  if (!round)
    return (
      <PageTitle title="Word review" description="Opening your flashcards…" />
    );

  const { id, scope, limit, wordIds, answers } = round;
  const position = answers.length;
  const wordId = wordIds[position];
  const word = data.words.find(
    (item) => item.id === wordId && !item.study.archived,
  );
  const revealed =
    revealedCard?.roundId === id && revealedCard.wordId === wordId;
  const restart = () => startWordReview({ scope, limit, origin });
  const undo = canUndoWordReview(data)
    ? () => {
        update((state) => undoWordReview(state, id, position));
        setRevealedCard({ roundId: id, wordId: wordIds[position - 1] });
      }
    : undefined;

  if (!wordIds.length)
    return (
      <>
        <PageTitle
          title="Your next words are waiting."
          description="Find a word in your library and choose Make flashcard to practice it here."
        />
        <Button onClick={() => navigate("words")}>
          Explore my word library
        </Button>
      </>
    );

  if (position === wordIds.length) {
    const recalled = answers.filter(Boolean).length;
    const backLabel = origin === "words" ? "Back to Words" : "Back to practice";
    function useInConversation() {
      const cards = wordIds
        .slice(0, 10)
        .map((id) => data.words.find((item) => item.id === id))
        .filter(Boolean);
      requestCoaching(
        `I just reviewed these Arabic words: ${cards.map((item) => `${item.arabic} (${item.english})`).join("; ")}. Guide a short fuṣḥā speaking exercise using them. Ask one question in Arabic, wait for my answer, and give useful feedback before continuing.`,
      );
    }
    return (
      <>
        <Completion
          title="Word review complete"
          text={`You reviewed ${wordIds.length} ${wordIds.length === 1 ? "word" : "words"} and recalled ${recalled}. Words that need another look are saved for review.`}
          primary={
            requestCoaching ? "Use them in a conversation" : "Practice again"
          }
          onPrimary={requestCoaching ? useInConversation : restart}
          secondary={requestCoaching ? "Practice again" : backLabel}
          onSecondary={requestCoaching ? restart : exit}
        />
        {requestCoaching && (
          <Button variant="secondary" onClick={exit}>
            {backLabel}
          </Button>
        )}
        {undo && (
          <Button variant="secondary" onClick={undo}>
            Undo last rating
          </Button>
        )}
      </>
    );
  }

  if (!word)
    return (
      <>
        <PageTitle
          title="This card has changed"
          description="Start a new round from your current flashcards."
        />
        <Button onClick={restart}>Start a new round</Button>
        <Button variant="secondary" onClick={exit}>
          Exit review
        </Button>
      </>
    );

  return (
    <ReviewCard
      word={word}
      context={wordStudyLabel(word.study, scope)}
      position={position + 1}
      total={wordIds.length}
      revealed={revealed}
      onReveal={() => setRevealedCard({ roundId: id, wordId })}
      onGrade={(remembered) => {
        if (!revealed) return;
        update((state) =>
          rateWordReview(state, { roundId: id, position, wordId, remembered }),
        );
        setRevealedCard(null);
      }}
      onUndo={undo}
      onExit={exit}
      speak={speak}
      preferences={data.preferences}
    />
  );
}
