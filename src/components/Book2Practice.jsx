import React, { useEffect, useId, useRef, useState } from "react";
import { Arabic, Button } from "./ui.jsx";
import { Icon } from "../icons.jsx";
import { book2GrammarTopics } from "../book2-grammar-data.js";
import {
  startBook2Practice,
  resolveBook2Task,
  gradeBook2Practice,
  advanceBook2Practice,
  summarizeBook2Practice,
} from "../book2-grammar.js";

const guidedTopics = book2GrammarTopics.filter((topic) => topic.guide);

function GrammarGuides({ showTranslations, initialTopic }) {
  return (
    <div className="book2-guides" role="group" aria-label="Grammar guides">
      {guidedTopics.map((topic) => (
        <details
          key={topic.id}
          className="book2-guide"
          name="book2-guide"
          open={topic.id === initialTopic || undefined}
        >
          <summary>
            {topic.title} <Arabic>{topic.arabicTitle}</Arabic>
          </summary>
          <p>{topic.summary}</p>
          <dl className="book2-guide-forms">
            {topic.guide.forms.map((form) => (
              <div key={form.arabic}>
                <dt>
                  <Arabic>{form.arabic}</Arabic>
                </dt>
                <dd>
                  {form.use}
                  <Arabic className="book2-guide-example">
                    {form.example}
                  </Arabic>
                  {showTranslations && <p>{form.translation}</p>}
                </dd>
              </div>
            ))}
          </dl>
          {topic.note && <p>{topic.note}</p>}
          <p>
            <a
              href={topic.guide.reference.url}
              target="_blank"
              rel="noreferrer"
            >
              {topic.guide.reference.label}
            </a>
          </p>
        </details>
      ))}
    </div>
  );
}

export function Book2Practice({ data, update, speak, initialTopic }) {
  const heading = useRef(null);
  const moveFocus = useRef(false);
  const detailId = useId();
  const round = data.book2Practice ?? null;
  const [topicId, setTopicId] = useState(
    () => initialTopic || round?.topicId || "all",
  );
  const [selection, setSelection] = useState(null);
  const task = round ? resolveBook2Task(round) : null;
  const summary = round ? summarizeBook2Practice(round) : null;
  const topic = book2GrammarTopics.find((item) => item.id === task?.topicId);
  const selectionKey = `${round?.id}:${task?.id}`;
  const savedChoice = round?.results[round.index];
  const choiceId = savedChoice
    ? (savedChoice.choiceId ?? "")
    : selection?.key === selectionKey
      ? selection.id
      : "";
  const feedback = task?.feedback;
  const active = Boolean(round && !summary?.completed);

  useEffect(() => {
    if (!moveFocus.current || !heading.current) return;
    moveFocus.current = false;
    heading.current.focus();
  }, [round]);

  function start() {
    const identity = { topicId, id: crypto.randomUUID(), now: Date.now() };
    moveFocus.current = true;
    setSelection(null);
    update((state) => startBook2Practice(state, identity));
  }
  function grade(skipped = false) {
    if (!task || feedback || (!skipped && !choiceId)) return;
    const request = { sessionId: round.id, taskId: task.id, choiceId, skipped };
    moveFocus.current = true;
    update((state) => {
      if (
        state.book2Practice?.id !== round.id ||
        state.book2Practice?.index !== round.index ||
        state.book2Practice.results.some((result) => result.taskId === task.id)
      )
        return {};
      return gradeBook2Practice(state, request, Date.now());
    });
  }
  function next() {
    if (!task || !feedback) return;
    moveFocus.current = true;
    setSelection(null);
    update((state) =>
      state.book2Practice?.id === round.id &&
      state.book2Practice?.index === round.index
        ? advanceBook2Practice(state, round.id, task.id, Date.now())
        : {},
    );
  }

  return (
    <section className="book2-review" aria-label="Book 2 grammar review">
      <div className="book2-intro">
        <div>
          <span className="small-label">YOUR CLASS · BOOK 2</span>
          <h2>Strengthen what you’re learning.</h2>
          <p>
            Choose a topic for four short questions. Open a guide to see when to
            use each form. Your place is saved.
          </p>
        </div>
        {!active && (
          <label className="book2-topic-choice" htmlFor="book2-review-topic">
            Review topic
            <select
              id="book2-review-topic"
              aria-label="Review topic"
              value={topicId}
              onChange={(event) => setTopicId(event.target.value)}
            >
              <option value="all">Mix my Book 2 topics</option>
              {book2GrammarTopics.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <GrammarGuides
        showTranslations={data.preferences.translations}
        initialTopic={initialTopic}
      />
      {initialTopic && active && round.topicId !== initialTopic && (
        <p className="muted">
          Your saved round continues below. The guide is open above.
        </p>
      )}
      {!round ? (
        <div className="book2-start">
          <Button onClick={start}>
            Start Book 2 review <Icon name="arrow" size={17} />
          </Button>
          <p>
            Past, present and command forms remain in the Verbs tab. Independent
            pronouns have their own tab.
          </p>
        </div>
      ) : summary?.completed ? (
        <div className="verb-session-complete">
          <div className="verb-practice-icon">
            <Icon name="check" size={30} />
          </div>
          <h2 ref={heading} tabIndex={-1} aria-describedby={detailId}>
            A little more familiar.
          </h2>
          <p id={detailId}>
            {summary.correct} of {summary.total} correct. Your answers are
            saved, and missed patterns get priority in later rounds.
          </p>
          <Button onClick={start}>
            Review another four <Icon name="refresh" size={17} />
          </Button>
        </div>
      ) : task ? (
        <>
          <div className="verb-practice-meta">
            <span>
              {round.index + 1} of {round.taskIds.length}
            </span>
            <span>{topic?.title ?? "Book 2 grammar"}</span>
          </div>
          <div className="progress-track">
            <span
              style={{
                width: `${(round.index / round.taskIds.length) * 100}%`,
              }}
            />
          </div>
          <form
            className="verb-answer-card book2-answer-card"
            onSubmit={(event) => {
              event.preventDefault();
              grade();
            }}
          >
            <span className="small-label">
              {topic?.lessonLabel ?? "FROM YOUR CLASS NOTES"}
            </span>
            <h2
              ref={feedback ? undefined : heading}
              tabIndex={-1}
              aria-describedby={task.arabic ? detailId + "-prompt" : undefined}
            >
              {task.prompt}
            </h2>
            {task.arabic && (
              <Arabic className="book2-sentence" id={detailId + "-prompt"}>
                {task.arabic}
              </Arabic>
            )}
            <div
              className="book2-options"
              role="group"
              aria-label="Choose the Arabic answer"
            >
              {/* Case and person choices need their vowels even when reading marks are hidden. */}
              {task.options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  disabled={Boolean(feedback)}
                  aria-pressed={choiceId === option.id}
                  className={choiceId === option.id ? "chosen" : ""}
                  onClick={() =>
                    setSelection({ key: selectionKey, id: option.id })
                  }
                >
                  <Arabic>{option.arabic}</Arabic>
                </button>
              ))}
            </div>
            {!feedback ? (
              <div className="verb-answer-actions">
                <Button type="submit" disabled={!choiceId}>
                  Check answer <Icon name="check" size={17} />
                </Button>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => grade(true)}
                >
                  Show the answer
                </button>
              </div>
            ) : (
              <div
                className={`verb-answer-feedback ${feedback.correct ? "correct" : "retry"}`}
              >
                <h3 ref={heading} tabIndex={-1} aria-describedby={detailId}>
                  {feedback.correct ? "That’s it." : "One to revisit."}
                </h3>
                <div className="book2-correct-answer">
                  <Arabic>{feedback.answer}</Arabic>
                  <button
                    type="button"
                    className="sound-button"
                    aria-label="Hear the correct answer"
                    onClick={() => speak(feedback.answer)}
                  >
                    <Icon name="sound" size={17} />
                  </button>
                </div>
                {data.preferences.translations && feedback.translation && (
                  <p>{feedback.translation}</p>
                )}
                <p id={detailId}>{feedback.explanation}</p>
                <Button type="button" onClick={next}>
                  {round.index + 1 === round.taskIds.length
                    ? "Finish review"
                    : "Next question"}
                  <Icon name="arrow" size={17} />
                </Button>
              </div>
            )}
          </form>
          <details className="verb-usage-notes book2-source">
            <summary>Lesson source</summary>
            <p>{task.source.note}</p>
            <p>{task.source?.locator ?? topic?.source?.locator}</p>
            {(task.source?.url ?? topic?.source?.url) && (
              <a
                href={task.source?.url ?? topic?.source?.url}
                target="_blank"
                rel="noreferrer"
              >
                {task.source.linkLabel ?? "Open my Notion notes"}
              </a>
            )}
          </details>
        </>
      ) : null}
    </section>
  );
}
