import React, { useState } from "react";
import { Icon } from "../icons.jsx";
import { displayArabic } from "../data.js";
import { Arabic } from "./ui.jsx";
const safeLink = (url) => {
  try {
    const u = new URL(url);
    return ["http:", "https:"].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
};
export function WordTile({ word, data, speak, expanded = false }) {
  const [open, setOpen] = useState(expanded),
    url = safeLink(word.source?.url);
  return (
    <article className={`word-tile ${open ? "expanded" : ""}`}>
      <div className="word-top">
        <button
          className="word-reveal"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Arabic>{displayArabic(word.arabic, data.preferences.vowels)}</Arabic>
        </button>
        <button
          className="sound-button"
          aria-label={`Hear ${word.english}`}
          onClick={() => speak(word.arabic)}
        >
          <Icon name="sound" size={18} />
        </button>
      </div>
      <div className="word-meaning">{word.english}</div>
      {open && (
        <div className="word-detail">
          <span className="word-status">
            {word.reviewStatus === "pending"
              ? "Waiting for your check"
              : word.status || "New"}
          </span>
          <p className="review-label">
            {word.reviewStatus === "ai-reviewed"
              ? "AI-reviewed starter · not human verified"
              : word.reviewStatus === "personal"
                ? "Checked for personal practice"
                : "Imported · not approved for practice"}
          </p>
          {word.lemma && (
            <p>
              Dictionary form{" "}
              <Arabic>
                {displayArabic(word.lemma, data.preferences.vowels)}
              </Arabic>
              {word.partOfSpeech && ` · ${word.partOfSpeech}`}
            </p>
          )}
          {word.root && (
            <p>
              Root <Arabic>{word.root}</Arabic>
            </p>
          )}
          {!!word.forms?.length && (
            <p>
              {word.forms.map((f, i) => (
                <React.Fragment key={i}>
                  {i > 0 && " · "}
                  <Arabic>
                    {displayArabic(f.arabic, data.preferences.vowels)}
                  </Arabic>
                  {f.label && ` (${f.label})`}
                </React.Fragment>
              ))}
            </p>
          )}
          {word.example && (
            <>
              <Arabic className="example">
                {displayArabic(word.example, data.preferences.vowels)}
              </Arabic>
              {data.preferences.translations && <p>{word.translation}</p>}
            </>
          )}
          {(word.source || word.usageNotes) && (
            <details className="word-source-details">
              <summary>Source & notes</summary>
              {word.usageNotes && <p>{word.usageNotes}</p>}
              {word.source && (
                <p className="word-source">
                  {url ? (
                    <a href={url} target="_blank" rel="noreferrer">
                      {word.source.title}
                    </a>
                  ) : (
                    word.source.title
                  )}
                  {word.source.locator && ` · ${word.source.locator}`}
                  {word.source.attribution && (
                    <>
                      <br />
                      {word.source.attribution}
                    </>
                  )}
                  {word.source.license && (
                    <>
                      <br />
                      {word.source.license}
                    </>
                  )}
                </p>
              )}
            </details>
          )}
        </div>
      )}
    </article>
  );
}
