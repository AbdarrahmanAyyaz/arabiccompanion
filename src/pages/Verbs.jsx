import React, { useState } from "react";
import { Arabic, Button, PageTitle } from "../components/ui.jsx";
import { Icon } from "../icons.jsx";
import { Book2Practice } from "../components/Book2Practice.jsx";
import { ClassGrammarReference } from "../components/ClassGrammarReference.jsx";
import { book2GrammarTopics } from "../book2-grammar-data.js";
import { displayArabic } from "../data.js";
import { studentBuild } from "../app-config.js";
import {
  verbLessons,
  pronouns,
  getEligiblePronouns,
  makeVerbSession,
  checkVerbAnswer,
  recordVerbAnswer,
  makePronounSession,
  recordPronounAnswer,
} from "../verbs.js";
import "../verbs.css";

const tenses = [
  {
    id: "past",
    arabic: "الْمَاضِي",
    title: "Past",
    hint: "A completed action",
    example: "past",
    field: "lemma",
    person: "هُوَ",
  },
  {
    id: "present",
    arabic: "الْمُضَارِع",
    title: "Present",
    hint: "An ongoing or habitual action",
    example: "present",
    field: "present",
    person: "هُوَ",
  },
  {
    id: "imperative",
    arabic: "الْأَمْر",
    title: "Command",
    hint: "Ask someone to do something",
    example: "imperative",
    field: "imperative",
    person: "أَنْتَ",
  },
];
const pronounLabel = (pronoun) =>
  pronoun?.arabic ?? pronoun?.label ?? pronoun?.id ?? "";

export function Verbs({ data, update, speak, navigate, grammarTopic }) {
  const [topic, setTopic] = useState("book2");
  const [verbId, setVerbId] = useState(verbLessons[0]?.id ?? ""),
    [view, setView] = useState("learn"),
    [scope, setScope] = useState("core"),
    [mode, setMode] = useState("past"),
    [strictVowels, setStrictVowels] = useState(false),
    [session, setSession] = useState(null),
    [index, setIndex] = useState(0),
    [answer, setAnswer] = useState(""),
    [feedback, setFeedback] = useState(null),
    [results, setResults] = useState([]);
  const verb = verbLessons.find((item) => item.id === verbId) ?? verbLessons[0];
  const visible = (text) =>
    displayArabic(text ?? "", strictVowels || data.preferences.vowels);
  const tablePronouns = getEligiblePronouns("past", scope);
  const prompt = session?.[index];
  const promptVerb = prompt
    ? verbLessons.find((item) => item.id === prompt.verbId)
    : null;
  const promptPronoun = prompt
    ? pronouns.find((person) => person.id === prompt.pronounId)
    : null;
  const promptTense = tenses.find((tense) => tense.id === prompt?.mode);
  const complete = session && index >= session.length;
  const correctCount = results.filter((result) => result.correct).length;
  const savedPractice = Object.entries(data.verbProgress ?? {})
    .filter(([key]) => key.startsWith(`${verb?.id}:`))
    .reduce(
      (total, [, value]) => ({
        attempts: total.attempts + (value.attempts ?? 0),
        correct: total.correct + (value.correct ?? 0),
      }),
      { attempts: 0, correct: 0 },
    );

  function clearSession() {
    setSession(null);
    setIndex(0);
    setAnswer("");
    setFeedback(null);
    setResults([]);
  }
  function startSession() {
    const questions = makeVerbSession({ verbId, mode, scope, length: 6 });
    setSession(questions);
    setIndex(0);
    setAnswer("");
    setFeedback(null);
    setResults([]);
    setView("practice");
  }
  function finishAnswer(skipped = false) {
    if (!prompt || feedback || (!skipped && !answer.trim())) return;
    const correct =
      !skipped && checkVerbAnswer(answer, prompt.answer, { strictVowels });
    update((state) => recordVerbAnswer(state, prompt, correct));
    setResults((previous) => [...previous, { prompt, correct, skipped }]);
    setFeedback({ correct, skipped });
  }
  function nextQuestion() {
    setIndex((previous) => previous + 1);
    setAnswer("");
    setFeedback(null);
  }
  if (!verb)
    return (
      <PageTitle
        title="Verb practice is getting ready."
        description="The starter verbs have not loaded yet."
      />
    );

  return (
    <div className="verbs-page">
      <PageTitle
        title="Make your class Arabic stick."
        description="Review Book 2 grammar with your class vocabulary, or focus on verbs and pronouns."
      />
      <div className="grammar-topics" role="group" aria-label="Grammar topic">
        <button
          aria-pressed={topic === "book2"}
          onClick={() => setTopic("book2")}
        >
          <Arabic>الْكِتَابُ الثَّانِي</Arabic>
          <span>Book 2 review</span>
        </button>
        <button
          aria-pressed={topic === "verbs"}
          onClick={() => setTopic("verbs")}
        >
          <Arabic>الْأَفْعَال</Arabic>
          <span>Verbs</span>
        </button>
        <button
          aria-pressed={topic === "pronouns"}
          onClick={() => setTopic("pronouns")}
        >
          <Arabic>الضَّمَائِر</Arabic>
          <span>Pronouns</span>
        </button>
        {!studentBuild && (
          <button
            aria-pressed={topic === "class-reference"}
            onClick={() => setTopic("class-reference")}
          >
            <Arabic>مَرْجِعُ النَّحْوِ</Arabic>
            <span>Class reference</span>
          </button>
        )}
      </div>
      {topic === "book2" ? (
        <Book2Practice data={data} update={update} speak={speak} initialTopic={grammarTopic} />
      ) : topic === "pronouns" ? (
        <PronounPanel data={data} update={update} speak={speak} />
      ) : !studentBuild && topic === "class-reference" ? (
        <ClassGrammarReference />
      ) : (
        <>
          <section
            className="verbs-controls"
            aria-label="Verb learning options"
          >
            <label htmlFor="verb-choice">
              Choose a verb
              <select
                id="verb-choice"
                value={verb.id}
                onChange={(event) => {
                  setVerbId(event.target.value);
                  clearSession();
                }}
              >
                {verbLessons.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.lemma} — {item.meaning}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="verbs-scope">
              <legend>Pronouns</legend>
              {[
                ["core", "Common pronouns"],
                ["all", "All pronouns"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={scope === id}
                  onClick={() => {
                    setScope(id);
                    clearSession();
                  }}
                >
                  {label}
                </button>
              ))}
            </fieldset>
            <div
              className="verbs-view"
              role="group"
              aria-label="Learn or practice"
            >
              {["learn", "practice"].map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  onClick={() => setView(id)}
                >
                  {id === "learn" ? "Learn" : "Practice"}
                </button>
              ))}
            </div>
          </section>

          {view === "learn" ? (
            <>
              <section className="verbs-intro">
                <div>
                  <span className="small-label">YOUR VERB</span>
                  <h2>
                    <Arabic>{visible(verb.lemma)}</Arabic>
                    <span className="verbs-meaning">{verb.meaning}</span>
                  </h2>
                </div>
                <div className="verbs-facts">
                  {verb.root && (
                    <span>
                      Root <Arabic>{verb.root}</Arabic>
                    </span>
                  )}
                  {verb.pattern && (
                    <span>
                      Verb pattern <Arabic>{verb.pattern}</Arabic>
                    </span>
                  )}
                  {verb.masdar && (
                    <span>
                      Verbal noun <Arabic>{visible(verb.masdar)}</Arabic>
                    </span>
                  )}
                </div>
                {verb.note && (
                  <details className="verb-usage-notes">
                    <summary>Usage & pattern notes</summary>
                    <p>{verb.note}</p>
                    <p className="verb-source">
                      {verb.source.url ? (
                        <a
                          href={verb.source.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {verb.source.title}
                        </a>
                      ) : (
                        verb.source.title
                      )}
                      {" · "}
                      {verb.source.locator}
                    </p>
                  </details>
                )}
                <p className="verb-saved-evidence">
                  {savedPractice.attempts
                    ? `${savedPractice.attempts} practice answers recorded · ${savedPractice.correct} correct. Practice evidence, not a mastery score.`
                    : "Your practice attempts will be saved for this verb."}
                </p>
              </section>
              <div className="verb-tense-cards">
                {tenses.map((tense) => (
                  <section
                    className={`verb-tense-card ${tense.id}`}
                    key={tense.id}
                  >
                    <div className="verb-tense-heading">
                      <h3>
                        <Arabic>{tense.arabic}</Arabic>
                      </h3>
                      <span>{tense.title}</span>
                    </div>
                    <p className="verb-tense-hint">{tense.hint}</p>
                    <div className="verb-base">
                      <span className="verb-person">
                        <Arabic>{tense.person}</Arabic>
                      </span>
                      <Arabic>{visible(verb[tense.field])}</Arabic>
                      <button
                        className="sound-button"
                        aria-label={`Hear ${tense.title.toLowerCase()} of ${verb.meaning}`}
                        onClick={() => speak(verb[tense.field])}
                      >
                        <Icon name="sound" size={17} />
                      </button>
                    </div>
                    {verb.examples?.[tense.example] && (
                      <div className="verb-example">
                        <Arabic>
                          {visible(verb.examples[tense.example].arabic)}
                        </Arabic>
                        {data.preferences.translations && (
                          <p>{verb.examples[tense.example].english}</p>
                        )}
                      </div>
                    )}
                  </section>
                ))}
              </div>
              <section className="verb-table-section">
                <div className="section-heading">
                  <h2>One action, different people.</h2>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setView("practice");
                      clearSession();
                    }}
                  >
                    Try recalling it
                    <Icon name="arrow" size={17} />
                  </Button>
                </div>
                <p className="muted">
                  Commands address “you.” The dash means that a command does not
                  apply to that pronoun.
                </p>
                <div
                  className="verb-table-scroll"
                  role="region"
                  aria-label="Verb conjugation table"
                  tabIndex={0}
                >
                  <table className="verb-table">
                    <caption>
                      {verb.meaning} ·{" "}
                      {scope === "core" ? "Common pronouns" : "All pronouns"}
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Pronoun</th>
                        {tenses.map((tense) => (
                          <th key={tense.id} scope="col">
                            <Arabic>{tense.arabic}</Arabic>
                            <span>{tense.title}</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {tablePronouns.map((person) => (
                        <tr key={person.id}>
                          <th scope="row">
                            <Arabic>{pronounLabel(person)}</Arabic>
                            <span>{person.english}</span>
                          </th>
                          {[
                            verb.past?.[person.id] ??
                              verb.pastForms?.[person.id],
                            verb.presentForms?.[person.id],
                            verb.imperatives?.[person.id],
                          ].map((form, position) => (
                            <td key={position}>
                              {form ? (
                                <button
                                  className="verb-table-form"
                                  aria-label={`Hear ${tenses[position].title.toLowerCase()}, ${person.english}`}
                                  onClick={() => speak(form)}
                                >
                                  <Arabic>{visible(form)}</Arabic>
                                  <Icon name="sound" size={13} />
                                </button>
                              ) : (
                                <span className="verb-not-applicable">
                                  <span aria-hidden="true">—</span>
                                  <span className="visually-hidden">
                                    Not applicable
                                  </span>
                                </span>
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : (
            <section className="verb-practice-section">
              <div className="verb-practice-options">
                <label htmlFor="verb-tense-choice">
                  Practice
                  <select
                    id="verb-tense-choice"
                    value={mode}
                    onChange={(event) => {
                      setMode(event.target.value);
                      clearSession();
                    }}
                  >
                    {tenses.map((tense) => (
                      <option key={tense.id} value={tense.id}>
                        {tense.title} · {tense.arabic}
                      </option>
                    ))}
                    <option value="mixed">Mixed tenses</option>
                  </select>
                </label>
                <label className="verb-strict">
                  <input
                    type="checkbox"
                    checked={strictVowels}
                    disabled={!!session && !complete}
                    onChange={(event) => {
                      setStrictVowels(event.target.checked);
                      clearSession();
                    }}
                  />
                  Require vowel marks
                </label>
              </div>
              {!session ? (
                <div className="verb-practice-start">
                  <div className="verb-practice-icon">
                    <Icon name="leaf" size={30} />
                  </div>
                  <h2>A little recall goes a long way.</h2>
                  <p>
                    Type the form for the person shown.{" "}
                    {strictVowels
                      ? "Include the vowel marks shown in the reference table."
                      : "Short vowel marks are optional. The spelling still needs to match."}
                  </p>
                  <p>
                    {mode === "imperative"
                      ? `${getEligiblePronouns("imperative", scope).length} command pronouns in this selection.`
                      : "A short session of up to six different forms."}
                  </p>
                  <Button onClick={startSession}>
                    Start verb practice
                    <Icon name="arrow" size={17} />
                  </Button>
                </div>
              ) : complete ? (
                <div className="verb-session-complete" role="status">
                  <div className="verb-practice-icon">
                    <Icon name="check" size={30} />
                  </div>
                  <h2>Another small step.</h2>
                  <p>
                    You recalled {correctCount} of {session.length} forms. This
                    records practice, not mastery.
                  </p>
                  <div className="verb-result-list">
                    {results
                      .filter((result) => !result.correct)
                      .map((result, i) => {
                        const person = pronouns.find(
                          (item) => item.id === result.prompt.pronounId,
                        );
                        return (
                          <p key={i}>
                            <span>
                              {
                                tenses.find(
                                  (item) => item.id === result.prompt.mode,
                                )?.title
                              }{" "}
                              · {person?.english}
                            </span>
                            <Arabic>{result.prompt.answer}</Arabic>
                          </p>
                        );
                      })}
                  </div>
                  <Button onClick={startSession}>
                    Practice again
                    <Icon name="refresh" size={17} />
                  </Button>
                  <button
                    className="text-link"
                    onClick={() => setView("learn")}
                  >
                    Review the forms
                  </button>
                </div>
              ) : (
                <>
                  <div className="verb-practice-meta">
                    <span>
                      {index + 1} of {session.length}
                    </span>
                    <span>
                      {promptTense?.title} ·{" "}
                      {strictVowels
                        ? "Vowel marks required"
                        : "Vowel marks optional"}
                    </span>
                  </div>
                  <div className="progress-track">
                    <span
                      style={{ width: `${(index / session.length) * 100}%` }}
                    />
                  </div>
                  <form
                    className="verb-answer-card"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!feedback) finishAnswer();
                    }}
                  >
                    <span className="small-label">{promptVerb?.meaning}</span>
                    <h2>
                      How do you say it for{" "}
                      <Arabic>{pronounLabel(promptPronoun)}</Arabic>?
                    </h2>
                    <p>
                      {promptPronoun?.english} ·{" "}
                      <Arabic>{promptTense?.arabic}</Arabic>
                    </p>
                    <label htmlFor="verb-answer">
                      Your Arabic answer
                      <input
                        id="verb-answer"
                        key={prompt.id}
                        className="arabic"
                        lang="ar"
                        dir="rtl"
                        autoComplete="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        value={answer}
                        onChange={(event) => setAnswer(event.target.value)}
                        readOnly={!!feedback}
                        maxLength={100}
                        autoFocus
                        placeholder="اكتب هنا"
                      />
                    </label>
                    {!feedback && (
                      <div className="verb-answer-actions">
                        <Button type="submit" disabled={!answer.trim()}>
                          Check answer
                          <Icon name="check" size={17} />
                        </Button>
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => finishAnswer(true)}
                        >
                          Skip and see the answer
                        </button>
                      </div>
                    )}
                    {feedback && (
                      <div
                        className={`verb-answer-feedback ${feedback.correct ? "correct" : "retry"}`}
                        role="status"
                      >
                        <h3>
                          {feedback.correct
                            ? "That’s it."
                            : feedback.skipped
                              ? "A form to revisit."
                              : "A little adjustment."}
                        </h3>
                        <p>
                          {feedback.correct
                            ? strictVowels
                              ? "You recalled the vowelled form."
                              : "Spelling matched. Use full vowel checking for a complete vowel check."
                            : "The form to practice is:"}
                        </p>
                        <div>
                          <Arabic>{prompt.answer}</Arabic>
                          <button
                            type="button"
                            className="sound-button"
                            aria-label="Hear the answer"
                            onClick={() => speak(prompt.answer)}
                          >
                            <Icon name="sound" size={17} />
                          </button>
                        </div>
                        <Button type="button" onClick={nextQuestion}>
                          {index + 1 === session.length
                            ? "Finish session"
                            : "Next form"}
                          <Icon name="arrow" size={17} />
                        </Button>
                      </div>
                    )}
                  </form>
                </>
              )}
            </section>
          )}
        </>
      )}
      {topic !== "class-reference" && (
        <p className="verbs-source-note">
          {topic === "book2"
            ? `AI-reviewed Book 2 practice · ${book2GrammarTopics.length} topics · ${book2GrammarTopics.reduce((count, item) => count + item.exercises.length, 0)} questions based on your class notes and grammar supplements.`
            : topic === "verbs"
              ? `AI-reviewed fuṣḥā starter practice · ${verbLessons.length} verbs, with common and irregular patterns.`
              : "Independent personal pronouns · Start with common pronouns or review them all."}{" "}
          Listening uses your selected voice.
        </p>
      )}
      <button className="text-link" onClick={() => navigate("words")}>
        Back to my words
        <Icon name="arrow" size={15} />
      </button>
    </div>
  );
}

function PronounPanel({ data, update, speak }) {
  const [scope, setScope] = useState("core"),
    [view, setView] = useState("learn"),
    [session, setSession] = useState(null),
    [index, setIndex] = useState(0),
    [chosen, setChosen] = useState(""),
    [feedback, setFeedback] = useState(null),
    [results, setResults] = useState([]);
  const people = getEligiblePronouns("past", scope);
  const prompt = session?.[index];
  const complete = session && index >= session.length;
  function clear() {
    setSession(null);
    setIndex(0);
    setChosen("");
    setFeedback(null);
    setResults([]);
  }
  function start() {
    setSession(makePronounSession({ scope, length: 6 }));
    setIndex(0);
    setChosen("");
    setFeedback(null);
    setResults([]);
    setView("practice");
  }
  function grade(skipped = false) {
    if (!prompt || feedback || (!skipped && !chosen)) return;
    const selected = prompt.options.find((option) => option.id === chosen);
    const correct =
      !skipped &&
      selected?.arabic.normalize("NFC") === prompt.answer.normalize("NFC");
    update((state) => recordPronounAnswer(state, prompt, correct));
    setResults((previous) => [...previous, { prompt, correct }]);
    setFeedback({ correct, skipped });
  }
  const learned = Object.entries(data.verbProgress ?? {}).filter(([key]) =>
    key.startsWith("pronouns:identify:"),
  );
  const attempts = learned.reduce(
    (total, [, value]) => total + (value.attempts ?? 0),
    0,
  );
  return (
    <section className="pronouns-panel">
      <div className="pronoun-intro">
        <h2>Who is speaking?</h2>
        <p>
          Independent pronouns stand on their own: “I,” “you,” “he,” and “we.”
          Learn the person first, then connect it to a verb.
        </p>
        <p className="pronoun-vowel-note">
          Vowel marks stay visible here: <Arabic>أَنْتَ</Arabic> means “you” to
          a male, and <Arabic>أَنْتِ</Arabic> means “you” to a female.
        </p>
      </div>
      <div className="pronoun-controls">
        <fieldset className="verbs-scope">
          <legend>Pronouns to explore</legend>
          {[
            ["core", "Common pronouns"],
            ["all", "All pronouns"],
          ].map(([id, label]) => (
            <button
              key={id}
              aria-pressed={scope === id}
              onClick={() => {
                setScope(id);
                clear();
              }}
            >
              {label}
            </button>
          ))}
        </fieldset>
        <div
          className="verbs-view"
          role="group"
          aria-label="Learn or practice pronouns"
        >
          {["learn", "practice"].map((id) => (
            <button
              key={id}
              aria-pressed={view === id}
              onClick={() => setView(id)}
            >
              {id === "learn" ? "Learn" : "Practice"}
            </button>
          ))}
        </div>
      </div>
      {view === "learn" ? (
        <>
          <div className="pronoun-groups">
            {[
              ["first", "The speaker", "I / we"],
              ["second", "The person addressed", "You"],
              ["third", "The person spoken about", "He / she / they"],
            ].map(([person, title, hint]) => (
              <section className="pronoun-group" key={person}>
                <div>
                  <h3>{title}</h3>
                  <p>{hint}</p>
                </div>
                <div className="pronoun-reference-list">
                  {people
                    .filter((item) => item.person === person)
                    .map((item) => (
                      <article key={item.id}>
                        <div>
                          <Arabic>{pronounLabel(item)}</Arabic>
                          <button
                            className="sound-button"
                            aria-label={`Hear ${item.english}`}
                            onClick={() => speak(item.arabic)}
                          >
                            <Icon name="sound" size={15} />
                          </button>
                        </div>
                        <p>{item.english}</p>
                      </article>
                    ))}
                </div>
              </section>
            ))}
          </div>
          <div className="pronoun-learn-footer">
            <p>
              {people.length} pronouns in this selection.{" "}
              {attempts > 0
                ? `${attempts} identification attempts recorded.`
                : "Take your time getting familiar with them."}
            </p>
            <Button onClick={start}>
              Try pronoun practice
              <Icon name="arrow" size={17} />
            </Button>
          </div>
        </>
      ) : !session ? (
        <div className="verb-practice-start">
          <div className="verb-practice-icon">
            <Icon name="chat" size={30} />
          </div>
          <h2>A person, then a pronoun.</h2>
          <p>
            Read the English cue and choose its Arabic pronoun. Vowel marks help
            distinguish <Arabic>أَنْتَ</Arabic> from <Arabic>أَنْتِ</Arabic>.
          </p>
          <Button onClick={start}>
            Start pronoun practice
            <Icon name="arrow" size={17} />
          </Button>
        </div>
      ) : complete ? (
        <div className="verb-session-complete" role="status">
          <div className="verb-practice-icon">
            <Icon name="check" size={30} />
          </div>
          <h2>A little more familiar.</h2>
          <p>
            You recalled {results.filter((result) => result.correct).length} of{" "}
            {session.length} pronouns. Practice is recorded separately from
            mastery.
          </p>
          <div className="verb-result-list">
            {results
              .filter((result) => !result.correct)
              .map((result, i) => (
                <p key={i}>
                  <span>{result.prompt.english}</span>
                  <Arabic>{result.prompt.answer}</Arabic>
                </p>
              ))}
          </div>
          <Button onClick={start}>
            Practice again
            <Icon name="refresh" size={17} />
          </Button>
          <button className="text-link" onClick={() => setView("learn")}>
            Review the pronouns
          </button>
        </div>
      ) : (
        <>
          <div className="verb-practice-meta">
            <span>
              {index + 1} of {session.length}
            </span>
            <span>Choose the independent pronoun</span>
          </div>
          <div className="progress-track">
            <span style={{ width: `${(index / session.length) * 100}%` }} />
          </div>
          <form
            className="verb-answer-card pronoun-answer-card"
            onSubmit={(event) => {
              event.preventDefault();
              if (!feedback) grade();
            }}
          >
            <span className="small-label">HOW DO YOU SAY</span>
            <h2>{prompt.english}</h2>
            <div
              className="pronoun-options"
              role="group"
              aria-label="Arabic pronoun choices"
            >
              {prompt.options.map((option) => (
                <button
                  type="button"
                  key={option.id}
                  className={`${chosen === option.id ? "chosen" : ""} ${feedback && option.arabic.normalize("NFC") === prompt.answer.normalize("NFC") ? "correct" : ""}`}
                  aria-pressed={chosen === option.id}
                  disabled={!!feedback}
                  onClick={() => setChosen(option.id)}
                >
                  <Arabic>{option.arabic}</Arabic>
                </button>
              ))}
            </div>
            {!feedback ? (
              <div className="verb-answer-actions">
                <Button type="submit" disabled={!chosen}>
                  Check answer
                  <Icon name="check" size={17} />
                </Button>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => grade(true)}
                >
                  Skip and see the answer
                </button>
              </div>
            ) : (
              <div
                className={`verb-answer-feedback ${feedback.correct ? "correct" : "retry"}`}
                role="status"
              >
                <h3>
                  {feedback.correct
                    ? "That’s it."
                    : feedback.skipped
                      ? "One to revisit."
                      : "A little adjustment."}
                </h3>
                <div>
                  <Arabic>{prompt.answer}</Arabic>
                  <button
                    className="sound-button"
                    type="button"
                    aria-label="Hear the correct pronoun"
                    onClick={() => speak(prompt.answer)}
                  >
                    <Icon name="sound" size={17} />
                  </button>
                </div>
                <p>{prompt.english}</p>
                <Button
                  type="button"
                  onClick={() => {
                    setIndex((previous) => previous + 1);
                    setChosen("");
                    setFeedback(null);
                  }}
                >
                  {index + 1 === session.length
                    ? "Finish session"
                    : "Next pronoun"}
                  <Icon name="arrow" size={17} />
                </Button>
              </div>
            )}
          </form>
        </>
      )}
    </section>
  );
}
