import React, { useEffect, useState } from "react";
import { selectPracticeWords, reviewWord } from "../content.js";
import { displayArabic } from "../data.js";
import { Arabic, PageTitle, Button, Completion } from "../components/ui.jsx";
import { Icon } from "../icons.jsx";
import { DailyPractice } from "../components/DailyPractice.jsx";
import { VerbStudySection } from "../components/VerbStudySection.jsx";
import {
  lessonMaterials,
  studyGroups,
  studyLessonLabel,
  studyTypes,
  wordStudyLabel,
} from "../word-organization.js";

function focusVerbStudy() {
  const section = document.getElementById("verb-study");
  section?.scrollIntoView({ block: "start" });
  section?.focus({ preventScroll: true });
}

export function Practice(props) {
  const { requestedVerb, consumeVerbRequest } = props;
  const [book, setBook] = useState("all"),
    [longer, setLonger] = useState(false);
  useEffect(() => {
    if (!requestedVerb) return;
    const frame = requestAnimationFrame(() => {
      focusVerbStudy();
      consumeVerbRequest();
    });
    return () => cancelAnimationFrame(frame);
  }, [requestedVerb, consumeVerbRequest]);
  const words = selectPracticeWords(props.data, longer ? 10 : 3, {
    all: true,
    book,
  });
  return (
    <>
      <PageTitle
        title="Practice today."
        description="Practice verb forms, review your flashcards, or work on a class grammar pattern."
      >
        <Button onClick={focusVerbStudy}>Practice verb conjugations</Button>
        <Button
          variant="secondary"
          disabled={props.studyLoading}
          onClick={() =>
            props.startWordReview({
              scope: { group: book },
              limit: longer ? 10 : 3,
            })
          }
        >
          {words.length
            ? `Review ${words.length} ${words.length === 1 ? "word" : "words"}`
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
          <label>
            <input
              type="checkbox"
              checked={longer}
              onChange={(e) => setLonger(e.target.checked)}
            />
            Longer word round · up to 10 cards
          </label>
        </details>
        {!words.length && (
          <p>
            No flashcards in this selection yet. Find a word in Words and choose
            Make flashcard.
          </p>
        )}
        {props.requestCoaching && (
          <button
            className="text-link"
            disabled={!words.length}
            onClick={() =>
              props.requestCoaching(
                `Help me use these saved words in a short fuṣḥā conversation: ${words.map((w) => `${w.arabic} (${w.english})`).join("; ")}. Start with one short question and wait for my answer. Explain unfamiliar words only when I ask.`,
              )
            }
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

export function WordReview({
  data,
  update,
  navigate,
  speak,
  requestCoaching,
  reviewOptions = { scope: {}, limit: 5 },
}) {
  const { scope, limit, origin } = reviewOptions;
  const scopeGroup = scope.group === "all" ? "" : studyGroups[scope.group];
  const description = [
    scope.lesson && scope.lesson !== "all"
      ? studyLessonLabel(scope.group, Number(scope.lesson), {
          includeBook: true,
        })
      : scopeGroup,
    scope.wordType !== "all" && studyTypes[scope.wordType],
    scope.topic && scope.topic !== "all" && scope.topic,
    scope.material !== "all" && lessonMaterials[scope.material],
  ]
    .filter(Boolean)
    .join(" · ");
  const [queue, setQueue] = useState(() =>
      selectPracticeWords(data, limit, {
        all: true,
        scope,
      }),
    ),
    [index, setIndex] = useState(0),
    [revealed, setRevealed] = useState(false),
    [recalled, setRecalled] = useState(0);
  const word = queue[index];
  function grade(remembered) {
    update((s) =>
      reviewWord(s, word.id, remembered, Date.now(), { all: true }),
    );
    setRecalled((r) => r + (remembered ? 1 : 0));
    setIndex((i) => i + 1);
    setRevealed(false);
  }
  function restart() {
    setQueue(
      selectPracticeWords(data, limit, {
        all: true,
        scope,
      }),
    );
    setIndex(0);
    setRevealed(false);
    setRecalled(0);
  }
  if (!queue.length)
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
  if (!word)
    return (
      <>
        {origin === "words" && (
          <button className="text-link" onClick={() => navigate("words")}>
            Back to your word selection
          </button>
        )}
        <Completion
          title="Word review complete"
          text={`You reviewed ${queue.length} ${queue.length === 1 ? "word" : "words"} and recalled ${recalled}. Words that need another look are saved for review.`}
          primary={
            requestCoaching ? "Use them in a conversation" : "Practice again"
          }
          onPrimary={
            requestCoaching
              ? () =>
                  requestCoaching(
                    `I just reviewed these Arabic words: ${queue.map((item) => `${item.arabic} (${item.english})`).join("; ")}. Guide a short fuṣḥā speaking exercise using them. Ask one question in Arabic, wait for my answer, and give useful feedback before continuing.`,
                  )
              : restart
          }
          secondary={requestCoaching ? "Practice again" : "Back to practice"}
          onSecondary={requestCoaching ? restart : () => navigate("practice")}
        />
      </>
    );
  const study = word.study;
  const wordContext = wordStudyLabel(study, scope);
  return (
    <>
      {origin === "words" && (
        <button className="text-link" onClick={() => navigate("words")}>
          Back to your word selection
        </button>
      )}
      <PageTitle
        title="Word review"
        description={
          description || "Recall the Arabic, then reveal the answer."
        }
      />
      <div className="practice-meta">
        <span>
          {index + 1} of {queue.length} {queue.length === 1 ? "word" : "words"}
        </span>
        <span>From your saved flashcards</span>
      </div>
      <div className="progress-track practice-progress">
        <span style={{ width: `${(index / queue.length) * 100}%` }} />
      </div>
      <section className="flashcard">
        <span className="small-label">CAN YOU SAY THIS IN ARABIC?</span>
        {wordContext && (
          <p className="flash-word-context" dir="auto">
            {wordContext}
          </p>
        )}
        <h2>{word.english}</h2>
        {revealed ? (
          <>
            <Arabic className="flash-word">
              {displayArabic(word.arabic, data.preferences.vowels)}
            </Arabic>
            <button
              className="sound-button"
              aria-label="Listen to answer"
              onClick={() => speak(word.arabic)}
            >
              <Icon name="sound" />
            </button>
            <p className="flash-word-root">
              <span>Root</span>
              {study.root ? (
                <Arabic>{study.root}</Arabic>
              ) : (
                <span className="word-root-missing">{study.rootMissing}</span>
              )}
            </p>
            {study.rootSource && (
              <p className="flash-root-source">{study.rootSource}</p>
            )}
            {word.example && (
              <Arabic className="flash-example">
                {displayArabic(word.example, data.preferences.vowels)}
              </Arabic>
            )}
            {data.preferences.translations && word.translation && (
              <p>{word.translation}</p>
            )}
          </>
        ) : (
          <>
            <div className="recall-decoration">
              <Icon name="leaf" size={48} />
            </div>
            <p>Say it aloud, or recall it in your mind.</p>
            <Button onClick={() => setRevealed(true)}>
              Reveal the word
              <Icon name="arrow" />
            </Button>
          </>
        )}
      </section>
      {revealed && (
        <div className="recall-actions">
          <Button variant="secondary" onClick={() => grade(false)}>
            <Icon name="refresh" />
            Another look
          </Button>
          <Button onClick={() => grade(true)}>
            <Icon name="check" />I remembered
          </Button>
        </div>
      )}
      <p className="source-note">
        An honest “another look” is a good step forward.
      </p>
    </>
  );
}
