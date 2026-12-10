import React, { useEffect, useId, useRef } from "react";
import { displayArabic } from "../data.js";
import { Icon } from "../icons.jsx";
import { Arabic, Button } from "./ui.jsx";
import "../word-review.css";

export function ReviewCard({
  word,
  context,
  position,
  total,
  revealed,
  onReveal,
  onGrade,
  onUndo,
  onExit,
  speak,
  preferences,
}) {
  const titleId = useId();
  const prompt = useRef(null);
  const answer = useRef(null);
  const previousWord = useRef(word.id);
  const { root, rootMissing, rootSource } = word.study;
  const { vowels, translations } = preferences;
  const dictionaryForm = word.lemma !== word.arabic && word.lemma;
  const translation = translations && word.translation;
  const source = [word.source?.title, word.source?.locator]
    .filter(Boolean)
    .join(" · ");
  const hasDetails =
    word.example ||
    translation ||
    dictionaryForm ||
    word.forms?.length ||
    word.usageNotes ||
    rootSource ||
    source;

  useEffect(() => {
    if (revealed) answer.current?.focus({ preventScroll: true });
    else if (word.id !== previousWord.current) prompt.current?.focus();
    previousWord.current = word.id;
  }, [revealed, word.id]);

  return (
    <section className="word-review" aria-labelledby={titleId}>
      <header className="word-review-header">
        <button type="button" className="word-review-utility" onClick={onExit}>
          <Icon name="close" size={16} />
          Exit
        </button>
        <div className="word-review-heading">
          <h1 id={titleId}>Word review</h1>
          <p aria-live="polite">
            Card {position} of {total}
          </p>
        </div>
        {onUndo && (
          <button
            type="button"
            className="word-review-utility word-review-undo"
            aria-label="Undo last rating"
            onClick={onUndo}
          >
            Undo
          </button>
        )}
      </header>
      {context && (
        <p className="word-review-context" dir="auto">
          {context}
        </p>
      )}
      {revealed ? (
        <div className="word-review-face word-review-answer">
          <h2 ref={answer} tabIndex={-1}>
            <Arabic>{displayArabic(word.arabic, vowels)}</Arabic>
          </h2>
          <p className="word-review-meaning" dir="auto">
            {word.english}
          </p>
          <div className="word-review-study">
            <p className="word-review-root">
              Root {root ? <Arabic>{root}</Arabic> : <span>{rootMissing}</span>}
            </p>
            <button
              type="button"
              className="word-review-listen"
              aria-label="Listen to answer"
              onClick={() => speak(word.arabic)}
            >
              <Icon name="sound" size={17} />
              Listen
            </button>
          </div>
          {hasDetails && (
            <details className="word-review-details" key={word.id}>
              <summary>More details</summary>
              {word.example && (
                <p>
                  <Arabic>{displayArabic(word.example, vowels)}</Arabic>
                </p>
              )}
              {translation && <p dir="auto">{translation}</p>}
              {dictionaryForm && (
                <p>
                  Dictionary form{" "}
                  <Arabic>{displayArabic(dictionaryForm, vowels)}</Arabic>
                </p>
              )}
              {word.forms?.length > 0 && (
                <ul aria-label="Related forms">
                  {word.forms.map(({ arabic, label }, index) => (
                    <li key={`${arabic}:${label}:${index}`}>
                      <Arabic>{displayArabic(arabic, vowels)}</Arabic>{" "}
                      <span dir="auto">{label}</span>
                    </li>
                  ))}
                </ul>
              )}
              {word.usageNotes && <p dir="auto">{word.usageNotes}</p>}
              {rootSource && <p>Root recorded in {rootSource}</p>}
              {source && <p dir="auto">{source}</p>}
            </details>
          )}
        </div>
      ) : (
        <button
          type="button"
          className="word-review-face word-review-prompt"
          ref={prompt}
          aria-label={`Reveal the Arabic for ${word.english}`}
          onClick={onReveal}
        >
          <span className="word-review-cue">Say this in Arabic</span>
          <span className="word-review-gloss" dir="auto">
            {word.english}
          </span>
        </button>
      )}
      <div className="word-review-actions">
        <div className="word-review-action-row">
          {revealed ? (
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={() => onGrade(false)}
              >
                Another look
              </Button>
              <Button type="button" onClick={() => onGrade(true)}>
                I remembered
              </Button>
            </>
          ) : (
            <Button type="button" onClick={onReveal}>
              Show answer
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
