import React, { useState } from "react";
import { selectPracticeWords, reviewWord } from "../content.js";
import { displayArabic } from "../data.js";
import { Arabic, PageTitle, Button, Completion } from "../components/ui.jsx";
import { Icon } from "../icons.jsx";
import { DailyPractice } from "../components/DailyPractice.jsx";

export function Practice(props) {
  return (
    <>
      <PageTitle
        title="Practice today."
        description="Choose a quick Book 2 review, or warm up your verbs and pronouns."
      >
        <Button onClick={() => props.navigate("verbs")}>
          Book 2 grammar review
        </Button>
        <Button variant="secondary" onClick={() => props.navigate("review")}>
          Review my flashcards
        </Button>
      </PageTitle>
      <DailyPractice
        data={props.data}
        update={props.update}
        speak={props.speak}
        onTalk={props.requestCoaching}
      />
    </>
  );
}

export function WordReview({ data, update, navigate, speak, requestCoaching }) {
  const [queue, setQueue] = useState(() =>
      selectPracticeWords(data, 5, { all: true }),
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
    setQueue(selectPracticeWords(data, 5, { all: true }));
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
        text={`You reviewed ${queue.length} words and recalled ${recalled}. Words that need another look are saved for review.`}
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
          {index + 1} of {queue.length} words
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
