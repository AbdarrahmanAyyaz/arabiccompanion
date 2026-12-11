import React, { useEffect, useId, useRef, useState } from "react";
import {
  checkVerbAnswer,
  makeVerbSession,
  pronouns,
  recordVerbAnswer,
  verbLessons,
} from "../verbs.js";
import { Arabic, Button } from "./ui.jsx";
import { Icon } from "../icons.jsx";
import "../verb-study.css";

const tenseNames = {
  past: "Past",
  present: "Present (indicative)",
};

function formsFor(verb, mode) {
  return mode === "past" ? verb.past : verb.presentForms;
}

function choicesFor(prompt, verb) {
  const forms = [...new Set(Object.values(formsFor(verb, prompt.mode)))];
  const distractors = forms.filter((form) => form !== prompt.answer);
  const alternatives = [];
  while (alternatives.length < 3 && distractors.length) {
    alternatives.push(
      ...distractors.splice(Math.floor(Math.random() * distractors.length), 1),
    );
  }
  alternatives.splice(
    Math.floor(Math.random() * (alternatives.length + 1)),
    0,
    prompt.answer,
  );
  return alternatives;
}

export function VerbStudySection({ data, update, speak, initialVerb }) {
  const id = useId();
  const answerField = useRef(null);
  const promptHeading = useRef(null);
  const nextButton = useRef(null);
  const resultHeading = useRef(null);
  const [verbId, setVerbId] = useState(initialVerb || verbLessons[0].id);
  const [size, setSize] = useState("all");
  const [answerMode, setAnswerMode] = useState("type");
  const [strictVowels, setStrictVowels] = useState(false);
  const [round, setRound] = useState(null);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [results, setResults] = useState([]);
  const verb = verbLessons.find((item) => item.id === verbId);
  const prompt = round?.items[index];
  const complete = round !== null && !prompt;
  const result = results[index];
  const person = pronouns.find((item) => item.id === prompt?.pronounId);
  const misses = results.filter((item) => !item.correct);
  const attempts = Object.entries(data.verbProgress ?? {})
    .filter(
      ([key]) =>
        key.startsWith(verb.id + ":past:") ||
        key.startsWith(verb.id + ":present:"),
    )
    .reduce((sum, [, item]) => sum + item.attempts, 0);

  useEffect(() => {
    if (complete) resultHeading.current?.focus();
  }, [complete]);

  useEffect(() => {
    if (!prompt) return;
    if (result) nextButton.current?.focus();
    else if (answerMode === "type") answerField.current?.focus();
    else promptHeading.current?.focus();
  }, [prompt, result, answerMode]);

  function clearRound() {
    setRound(null);
    setIndex(0);
    setAnswer("");
    setResults([]);
  }

  function start(mode, retryItems) {
    const items =
      retryItems ??
      makeVerbSession({
        verbId: verb.id,
        mode,
        scope: size === "all" ? "all" : "core",
        length: size === "all" ? pronouns.length : 6,
      });
    setRound({
      mode,
      items: items.map((item) => ({
        ...item,
        ...(answerMode === "choose" ? { choices: choicesFor(item, verb) } : {}),
      })),
    });
    setIndex(0);
    setAnswer("");
    setResults([]);
  }

  function grade(value, skipped = false) {
    if (!prompt || result || (!skipped && !value.trim())) return;
    const correct =
      !skipped &&
      checkVerbAnswer(value, prompt.answer, {
        strictVowels: answerMode === "choose" || strictVowels,
      });
    update((state) => recordVerbAnswer(state, prompt, correct));
    setResults((previous) => [...previous, { prompt, correct, skipped }]);
  }

  function next() {
    setIndex((value) => value + 1);
    setAnswer("");
  }

  return (
    <section
      id="verb-study"
      tabIndex={-1}
      className="verb-study-section"
      aria-labelledby={id + "-title"}
    >
      <div className="verb-study-heading">
        <div>
          <h2 id={id + "-title"}>Verb conjugations</h2>
          <p>
            Study the active past and present, then practice with the table
            hidden.
          </p>
        </div>
        <label htmlFor={id + "-verb"}>
          Verb
          <select
            id={id + "-verb"}
            value={verb.id}
            disabled={!!prompt}
            onChange={(event) => {
              setVerbId(event.target.value);
              clearRound();
            }}
          >
            {verbLessons.map((item) => (
              <option key={item.id} value={item.id}>
                {item.lemma} · {item.meaning}
                {item.studyLabel ? " · " + item.studyLabel : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="verb-study-summary">
        <div>
          <Arabic>{verb.lemma}</Arabic>
          <span>{verb.meaning}</span>
        </div>
        <div>
          <span>Root</span>
          <Arabic>{verb.root}</Arabic>
        </div>
        {verb.studyLabel && <span>{verb.studyLabel}</span>}
        <span>
          {attempts} {attempts === 1 ? "answer" : "answers"} saved
        </span>
      </div>

      {!prompt && (
        <>
          {complete && (
            <div className="verb-study-result">
              <h3
                ref={resultHeading}
                tabIndex={-1}
                aria-describedby={id + "-recap"}
              >
                Round complete
              </h3>
              <p id={id + "-recap"}>
                You got {results.length - misses.length} of {results.length}{" "}
                forms correct.
              </p>
              {!!misses.length && (
                <Button
                  variant="secondary"
                  onClick={() =>
                    start(
                      round.mode,
                      misses.map((item) => item.prompt),
                    )
                  }
                >
                  Retry {misses.length}{" "}
                  {misses.length === 1 ? "missed form" : "missed forms"}
                </Button>
              )}
            </div>
          )}
          <div className="verb-study-controls">
            <label>
              Round
              <select
                value={size}
                onChange={(event) => setSize(event.target.value)}
              >
                <option value="all">All 13 pronoun forms</option>
                <option value="core">Quick round · 6 common forms</option>
              </select>
            </label>
            <label>
              Answer by
              <select
                value={answerMode}
                onChange={(event) => setAnswerMode(event.target.value)}
              >
                <option value="type">Typing the form</option>
                <option value="choose">Choosing the form</option>
              </select>
            </label>
            {answerMode === "type" && (
              <label className="verb-study-vowels">
                <input
                  type="checkbox"
                  checked={strictVowels}
                  onChange={(event) => setStrictVowels(event.target.checked)}
                />
                Require vowel marks
              </label>
            )}
          </div>
          <div className="verb-study-actions">
            <Button onClick={() => start("past")}>Practice past</Button>
            <Button variant="secondary" onClick={() => start("present")}>
              Practice present
            </Button>
          </div>
          <div
            className="verb-study-table-scroll"
            role="region"
            aria-label={verb.meaning + " past and present forms"}
            tabIndex={0}
          >
            <table className="verb-study-table">
              <caption>{verb.meaning} · 13 pronoun forms</caption>
              <thead>
                <tr>
                  <th scope="col">Pronoun</th>
                  <th scope="col">
                    <Arabic>الْمَاضِي</Arabic>
                    <span>Past</span>
                  </th>
                  <th scope="col">
                    <Arabic>الْمُضَارِع</Arabic>
                    <span>Present</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pronouns.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">
                      <Arabic>{row.arabic}</Arabic>
                      <span>{row.english}</span>
                    </th>
                    {["past", "present"].map((mode) => {
                      const form = formsFor(verb, mode)[row.id];
                      return (
                        <td key={mode}>
                          <button
                            className="verb-study-form"
                            aria-label={
                              "Hear " + mode + " form for " + row.english
                            }
                            onClick={() => speak(form)}
                          >
                            <Arabic>{form}</Arabic>
                            <Icon name="sound" size={14} />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {prompt && (
        <div className="verb-study-drill">
          <div className="verb-study-drill-meta">
            <span>
              {tenseNames[round.mode]} · {index + 1} of {round.items.length}
            </span>
            <button className="text-link" onClick={clearRound}>
              Back to the table
            </button>
          </div>
          <h3 id={id + "-prompt"} ref={promptHeading} tabIndex={-1}>
            {tenseNames[prompt.mode]} of <Arabic>{verb.lemma}</Arabic> for{" "}
            <Arabic>{person.arabic}</Arabic> ({person.english})
          </h3>
          {!result && answerMode === "type" && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                grade(answer);
              }}
            >
              <input
                aria-labelledby={id + "-prompt"}
                ref={answerField}
                lang="ar"
                dir="rtl"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={100}
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
              />
              <div className="verb-study-actions">
                <Button type="submit" disabled={!answer.trim()}>
                  Check form
                </Button>
                <button
                  className="text-link"
                  type="button"
                  onClick={() => grade("", true)}
                >
                  Show answer
                </button>
              </div>
            </form>
          )}
          {!result && answerMode === "choose" && (
            <>
              <div
                className="verb-study-choices"
                role="group"
                aria-labelledby={id + "-prompt"}
              >
                {prompt.choices.map((choice) => (
                  <Button
                    key={choice}
                    variant="secondary"
                    onClick={() => grade(choice)}
                  >
                    <Arabic>{choice}</Arabic>
                  </Button>
                ))}
              </div>
              <button className="text-link" onClick={() => grade("", true)}>
                Show answer
              </button>
            </>
          )}
          {result && (
            <div
              className={
                "verb-study-feedback" + (result.correct ? " correct" : "")
              }
            >
              <div role="status">
                <strong>{result.correct ? "Correct" : "Correct form"}</strong>
                <Arabic>{prompt.answer}</Arabic>
              </div>
              <button
                className="sound-button"
                aria-label="Hear the correct form"
                onClick={() => speak(prompt.answer)}
              >
                <Icon name="sound" size={16} />
              </button>
              <button className="button" ref={nextButton} onClick={next}>
                {index + 1 === round.items.length
                  ? "Finish round"
                  : "Next pronoun"}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
