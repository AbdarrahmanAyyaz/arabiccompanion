import React, { useState } from "react";
import { Icon } from "../icons.jsx";
import { displayArabic } from "../data.js";
import {
  getWordStudy,
  studyTypes,
  wordPlacementLabel,
  wordStudyLabel,
} from "../word-organization.js";
import { Arabic } from "./ui.jsx";
const safeLink = (url) => {
  try {
    const u = new URL(url);
    return ["http:", "https:"].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
};
export function WordTile({
  word,
  data,
  speak,
  expanded = false,
  scope,
  openVerbStudy,
}) {
  const [open, setOpen] = useState(expanded);
  const url = safeLink(word.source?.url);
  const study = word.study ?? getWordStudy(word, data.studyIndex);
  const placement = wordStudyLabel(study, scope);
  const otherPlacements = [
    ...new Set(study.placements.map(wordPlacementLabel)),
  ].filter((label) => label !== placement);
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
      <div className="word-card-context">
        {placement && (
          <span className="word-context-badge" dir="auto">
            {placement}
          </span>
        )}
        {study.type !== "unclassified" && (
          <span className="word-type-label">{studyTypes[study.type]}</span>
        )}
      </div>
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
              : word.reviewStatus === "sourced"
                ? "Recorded class vocabulary"
                : word.reviewStatus === "personal"
                  ? "Saved for personal practice"
                  : "Imported suggestion · not a flashcard"}
          </p>
          {word.lemma && (
            <p>
              Dictionary form{" "}
              <Arabic>
                {displayArabic(word.lemma, data.preferences.vowels)}
              </Arabic>
            </p>
          )}
          <p>
            Root{" "}
            {study.root ? (
              <Arabic>{study.root}</Arabic>
            ) : (
              <span>{study.rootMissing}</span>
            )}
          </p>
          {study.rootSource && <p>Root source: {study.rootSource}</p>}
          {study.verbId && openVerbStudy && (
            <button
              className="text-link"
              onClick={() => openVerbStudy(study.verbId)}
            >
              Practice this verb
            </button>
          )}
          {!!otherPlacements.length && (
            <p dir="auto">Also found in {otherPlacements.join(" • ")}</p>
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
                  {word.source.detailsFrom && (
                    <>
                      <br />
                      Added study details from {word.source.detailsFrom}
                    </>
                  )}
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
