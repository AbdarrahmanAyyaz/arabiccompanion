import React, { useState } from "react";
import { selectPracticeWords, reviewWord } from "../content.js";
import { displayArabic } from "../data.js";
import { Arabic, PageTitle, Button, Completion } from "../components/ui.jsx";
import { Icon } from "../icons.jsx";
import { DailyPractice } from "../components/DailyPractice.jsx";

export function Practice(props) {
  const [book, setBook] = useState("all"),
    [longer, setLonger] = useState(false);
  const words = selectPracticeWords(props.data, longer ? 10 : 3, {
    all: true,
    book,
  });
  return (
    <>
      <PageTitle
        title="Practice today."
        description="A few words, a class pattern, then use them with Noor. Stop whenever you like."
      >
        <Button
          onClick={() =>
            props.startWordReview({ book, limit: longer ? 10 : 3 })
          }
        >
          {words.length
            ? `Review ${words.length} ${words.length === 1 ? "word" : "words"}`
            : "Open word review"}
        </Button>
        <Button variant="secondary" onClick={() => props.navigate("verbs")}>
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
          strengthen one Book 2 pattern. Verbs and pronouns are below whenever
          you want a warm-up.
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
      </section>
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
  reviewOptions = { book: "all", limit: 5 },
}) {
  const [queue, setQueue] = useState(() =>
      selectPracticeWords(data, reviewOptions.limit, {
        all: true,
        book: reviewOptions.book,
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
      selectPracticeWords(data, reviewOptions.limit, {
        all: true,
        book: reviewOptions.book,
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
      <Completion
        title="Small practice. Lasting progress."
        text={`You reviewed ${queue.length} ${queue.length === 1 ? "word" : "words"} and recalled ${recalled}. Words that need another look are saved for review.`}
        primary="Use them in a conversation"
        onPrimary={() =>
          requestCoaching(
            `I just reviewed these Arabic words: ${queue.map((item) => `${item.arabic} (${item.english})`).join("; ")}. Guide a short fuṣḥā speaking exercise using them. Ask one question in Arabic, wait for my answer, and give useful feedback before continuing.`,
          )
        }
        secondary="Practice again"
        onSecondary={restart}
      />
    );
  return (
    <>
      <PageTitle
        title="A few words, a little progress."
        description="Take your time. Remembering gets easier with practice."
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
            <Arabic className="flash-example">
              {displayArabic(word.example, data.preferences.vowels)}
            </Arabic>
            {data.preferences.translations && <p>{word.translation}</p>}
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
