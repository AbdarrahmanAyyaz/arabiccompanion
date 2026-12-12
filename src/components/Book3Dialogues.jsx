import React, { useId } from "react";
import { displayArabic } from "../arabic.js";
import { Icon } from "../icons.jsx";
import { Arabic } from "./ui.jsx";
import "../book3-dialogues.css";

function ReadAloud({ label, onClick }) {
  return (
    <button
      className="sound-button"
      type="button"
      aria-label={label}
      onClick={onClick}
    >
      <Icon name="sound" size={19} />
    </button>
  );
}

function ReadingText({ arabic, english, label, speak, preferences }) {
  return (
    <>
      <div className="book3-listen-row">
        <Arabic className="book3-paragraph">
          {displayArabic(arabic, preferences.vowels)}
        </Arabic>
        <ReadAloud label={label} onClick={() => speak(arabic)} />
      </div>
      {preferences.translations && <p className="book3-english">{english}</p>}
    </>
  );
}

function Dialogue({ item, speak, preferences }) {
  return (
    <ol className="book3-turns" role="list" aria-label="Dialogue turns">
      {item.turns.map((turn, index) => (
        <li key={index}>
          <p className="book3-speaker">
            <Arabic>{displayArabic(turn.speaker, preferences.vowels)}</Arabic>
            {preferences.translations && <> · {turn.speakerEnglish}</>}
          </p>
          <ReadingText
            arabic={turn.arabic}
            english={turn.english}
            label={`Listen to ${turn.speakerEnglish}, line ${index + 1}`}
            speak={speak}
            preferences={preferences}
          />
        </li>
      ))}
    </ol>
  );
}

function GrammarAndPrompts({ item, vowels }) {
  return item.kind === "dialogue" ? (
    <>
      <h3>Grammar focus</h3>
      <ul className="book3-examples">
        {item.grammar.map((note) => {
          const [arabic, pattern] = note.split(" + ");
          return (
            <li key={note} dir="auto">
              <Arabic>{displayArabic(arabic, vowels)}</Arabic>
              {pattern && <> + {pattern}</>}
            </li>
          );
        })}
      </ul>
      <h3>
        Personal questions ·{" "}
        <Arabic>{displayArabic(item.personalTitleArabic, vowels)}</Arabic>
      </h3>
      <ul className="book3-examples">
        {item.personal.map((question) => (
          <li key={question} dir="rtl">
            <Arabic>{displayArabic(question, vowels)}</Arabic>
          </li>
        ))}
      </ul>
    </>
  ) : (
    <>
      <h3>{displayArabic(item.grammarTitle, vowels)}</h3>
      <ul className="book3-examples">
        {item.grammarExamples.map((example) => (
          <li key={example} dir="rtl">
            <Arabic>{displayArabic(example, vowels)}</Arabic>
          </li>
        ))}
      </ul>
    </>
  );
}

export function Book3Dialogues({ readings, speak, preferences }) {
  const headingId = useId();
  if (!readings?.length) return null;

  return (
    <section
      className="book3-readings"
      id="book3-readings"
      tabIndex={-1}
      aria-labelledby={headingId}
    >
      <h2 id={headingId}>Book 3 readings</h2>
      <p className="book3-source">
        <Arabic>
          {displayArabic(
            "سِلْسِلَةُ اللِّسَان، الجُزْءُ الثَّالِثُ",
            preferences.vowels,
          )}
        </Arabic>
      </p>
      {readings.map((item) => (
        <details className="book3-reading" key={item.id} name={headingId}>
          <summary>
            <strong>{item.title}</strong> ·{" "}
            <Arabic>
              {displayArabic(item.titleArabic, preferences.vowels)}
            </Arabic>
            {item.locator && <small> · {item.locator}</small>}
          </summary>
          <div className="book3-reading-content">
            {item.kind === "dialogue" ? (
              <Dialogue item={item} speak={speak} preferences={preferences} />
            ) : (
              <ReadingText
                arabic={item.arabic}
                english={item.english}
                label={`Listen to ${item.title}`}
                speak={speak}
                preferences={preferences}
              />
            )}
            <h3>Comprehension</h3>
            <p>
              Answer in Arabic, then open a question to see its model answer.
            </p>
            <div className="book3-questions">
              {item.questions.map(({ arabic, answer }, index) => (
                <details key={index}>
                  <summary dir="rtl">
                    <Arabic>{displayArabic(arabic, preferences.vowels)}</Arabic>
                  </summary>
                  <Arabic className="book3-paragraph">
                    {displayArabic(answer, preferences.vowels)}
                  </Arabic>
                </details>
              ))}
            </div>
            <GrammarAndPrompts item={item} vowels={preferences.vowels} />
          </div>
        </details>
      ))}
    </section>
  );
}
