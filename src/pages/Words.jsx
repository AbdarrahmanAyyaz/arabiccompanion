import React, { useEffect, useMemo, useState } from "react";
import {
  approveEntry,
  commitImport,
  getLibraryWords,
  getWords,
  prepareImport,
} from "../content.js";
import { Arabic, PageTitle, Button } from "../components/ui.jsx";
import { WordTile } from "../components/WordTile.jsx";
import { VocabularyCapture } from "../components/VocabularyCapture.jsx";
import { Icon } from "../icons.jsx";

function readableDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      });
}

export function Words({
  data,
  update,
  notify,
  speak,
  requestLookup,
  navigate,
  materialRequested,
  consumeMaterialRequest,
  wordFormRequested,
  consumeWordFormRequest,
  startWordReview,
}) {
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("All words"),
    [adding, setAdding] = useState(false),
    [addSeed, setAddSeed] = useState({ arabic: "", english: "" }),
    [visibleCount, setVisibleCount] = useState(60),
    [materialOpen, setMaterialOpen] = useState(false),
    [staged, setStaged] = useState(null),
    [importPayload, setImportPayload] = useState(null),
    [importMethod, setImportMethod] = useState(""),
    [importError, setImportError] = useState("");

  useEffect(() => {
    if (!materialRequested) return;
    setMaterialOpen(true);
    consumeMaterialRequest?.();
  }, [materialRequested, consumeMaterialRequest]);
  useEffect(() => {
    if (wordFormRequested) {
      openWordForm();
      consumeWordFormRequest?.();
    }
  }, [wordFormRequested, consumeWordFormRequest]);

  const pendingCount = data.entries.filter(
    (entry) => entry.reviewStatus === "pending",
  ).length;
  const cardCount = getWords(data, { all: true }).length;
  const words = useMemo(
    () => getLibraryWords(data, { query, filter }),
    [data.entries, data.progress, query, filter],
  );
  const visibleWords = words.slice(0, visibleCount);
  function openWordForm(seed = "") {
    const value = seed.trim().slice(0, 80);
    setAddSeed(
      /\p{Script=Arabic}/u.test(value)
        ? { arabic: value, english: "" }
        : { arabic: "", english: value },
    );
    setAdding(true);
  }
  function add(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      arabic = f.get("arabic").trim().normalize("NFC"),
      english = f.get("english").trim();
    if (!arabic || !english) return;
    if (
      data.entries.some(
        (w) =>
          w.arabic.normalize("NFC") === arabic &&
          w.english.toLowerCase() === english.toLowerCase(),
      )
    )
      return notify(
        "That word and meaning are already in your library. Find it below to make a flashcard.",
      );
    const id = crypto.randomUUID();
    update((s) => ({
      entries: [
        ...s.entries,
        {
          id,
          arabic,
          english,
          root: "",
          example: "",
          translation: "",
          category: "My additions",
          reviewStatus: "personal",
          source: {
            id: "personal-notes",
            title: "My own notes",
            url: "",
            locator: "Manually added and checked by me",
          },
        },
      ],
      collections: s.collections.some((c) => c.id === "personal")
        ? s.collections.map((c) =>
            c.id === "personal" ? { ...c, entryIds: [...c.entryIds, id] } : c,
          )
        : [
            ...s.collections,
            {
              id: "personal",
              title: "My additions",
              description: "My own practice words",
              entryIds: [id],
            },
          ],
    }));
    setAdding(false);
    setFilter("All words");
    setQuery(arabic);
    notify("Flashcard saved for your personal practice.");
  }
  function clearPreview() {
    setStaged(null);
    setImportPayload(null);
    setImportError("");
  }
  function stagePayload(payload, { method = "json" } = {}) {
    clearPreview();
    const preview = prepareImport(data, payload);
    if (!preview.summary) throw new Error(preview.errors.join(" "));
    setImportPayload(payload);
    setImportMethod(method);
    setStaged(preview);
    setImportError("");
  }
  async function previewFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    clearPreview();
    if (!file) return;
    if (file.size > 5 * 1024 * 1024)
      return setImportError("Choose a vocabulary JSON smaller than 5 MB.");
    try {
      stagePayload(JSON.parse(await file.text()));
    } catch (error) {
      setImportError(
        error instanceof SyntaxError
          ? "That file could not be read. Choose a valid vocabulary JSON file."
          : error.message,
      );
    }
  }
  function importFile() {
    try {
      const patch = commitImport(data, staged);
      update({ ...patch, selectedSetId: data.selectedSetId });
      clearPreview();
      setMaterialOpen(false);
      setFilter("To check");
      setQuery("");
      notify(
        "Words added to your library. Choose Make flashcard on the ones you want to practice.",
      );
    } catch (error) {
      setImportError(error.message);
      setStaged(null);
    }
  }
  return (
    <>
      <PageTitle
        title="Your word library."
        description="Search all your saved words. Make flashcards for the ones you want to practice."
      >
        <div className="words-add-actions">
          <Button
            onClick={() => setMaterialOpen(!materialOpen)}
            aria-expanded={materialOpen}
            aria-controls="words-material"
          >
            <Icon name={materialOpen ? "close" : "plus"} />
            {materialOpen ? "Close material" : "Add material"}
          </Button>
          <button
            className="text-link"
            onClick={() => (adding ? setAdding(false) : openWordForm())}
            aria-expanded={adding}
          >
            {adding ? "Close word form" : "Add a word"}
          </button>
        </div>
      </PageTitle>
      {adding && (
        <form
          key={`${addSeed.arabic}:${addSeed.english}`}
          className="add-word-form"
          onSubmit={add}
        >
          <label>
            Arabic word
            <input
              name="arabic"
              defaultValue={addSeed.arabic}
              lang="ar"
              dir="rtl"
              maxLength={80}
              required
              autoFocus
              placeholder="كَلِمَةٌ"
            />
          </label>
          <label>
            English meaning
            <input
              name="english"
              defaultValue={addSeed.english}
              maxLength={120}
              required
              placeholder="word"
            />
          </label>
          <Button type="submit">
            Make flashcard
            <Icon name="check" />
          </Button>
        </form>
      )}
      {materialOpen && (
        <div id="words-material">
          <VocabularyCapture onExtract={stagePayload} notify={notify} />
          <details className="words-advanced-import">
            <summary>Advanced · import vocabulary JSON</summary>
            <p>
              Use a prepared vocabulary file.{" "}
              <a href="/vocabulary-import-example.json" download>
                Download an example
              </a>
              .
            </p>
            <label className="file-picker">
              Choose vocabulary JSON
              <input
                type="file"
                accept=".json,application/json"
                onChange={previewFile}
              />
            </label>
          </details>
        </div>
      )}
      {(importError || staged?.summary) && (
        <section
          className="import-panel words-import-preview"
          aria-label="Preview words before importing"
        >
          {importError && (
            <p role="alert" className="chat-error">
              {importError}
            </p>
          )}
          {staged?.summary && (
            <div className="import-preview" aria-live="polite">
              <h2>Preview {importPayload?.collection.title || "your words"}</h2>
              {importMethod === "notion" && (
                <p className="words-snapshot-meta">
                  Notion snapshot · refreshed by your assistant
                  {importPayload.source.revision && (
                    <span>
                      Source revision:{" "}
                      {readableDate(importPayload.source.revision)}
                    </span>
                  )}
                  {importPayload.source.acquiredAt && (
                    <span>
                      Snapshot acquired:{" "}
                      {readableDate(importPayload.source.acquiredAt)}
                    </span>
                  )}
                </p>
              )}
              {!!staged.entries.length && (
                <div className="words-suggestion-preview">
                  {staged.entries.slice(0, 4).map((entry) => (
                    <div key={entry.id}>
                      <Arabic>{entry.arabic}</Arabic>
                      <span>{entry.english}</span>
                      {entry.example && (
                        <Arabic className="words-preview-example">
                          {entry.example}
                        </Arabic>
                      )}
                    </div>
                  ))}
                  {staged.entries.length > 4 && (
                    <p>
                      And {staged.entries.length - 4} more to check after
                      importing.
                    </p>
                  )}
                </div>
              )}
              <p>
                {staged.summary.total} records: {staged.summary.new} new ·{" "}
                {staged.summary.unchanged} unchanged · {staged.summary.conflict}{" "}
                conflicts · {staged.summary.rejected} rejected.{" "}
                {staged.summary.pending} new entries will wait for your check.
              </p>
              {!!staged.errors.length && (
                <ul>
                  {staged.errors.slice(0, 5).map((error, i) => (
                    <li key={i}>{error}</li>
                  ))}
                </ul>
              )}
              <Button
                onClick={importFile}
                disabled={!staged.summary.new && !staged.summary.unchanged}
              >
                Import for review
              </Button>
              <button className="text-link" onClick={clearPreview}>
                Cancel
              </button>
            </div>
          )}
        </section>
      )}
      <div className="words-review-next">
        <p>
          {data.entries.length.toLocaleString()} saved words ·{" "}
          {cardCount.toLocaleString()} flashcards. Making a flashcard saves it
          for your personal practice; it does not verify the translation.
        </p>
        {cardCount > 0 && (
          <Button
            variant="secondary"
            onClick={() =>
              startWordReview ? startWordReview() : navigate("review")
            }
          >
            Review my flashcards <Icon name="arrow" />
          </Button>
        )}
      </div>
      <div className="word-toolbar">
        <label className="search-field">
          <Icon name="search" />
          <input
            aria-label="Search all saved words"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleCount(60);
            }}
            placeholder="Search all saved words…"
          />
        </label>
        <div className="filter-tabs" aria-label="Filter words">
          {[
            "All words",
            "My flashcards",
            "To check",
            "Needs review",
            "Practiced",
          ].map((f) => (
            <button
              key={f}
              aria-pressed={filter === f}
              onClick={() => {
                setFilter(f);
                setVisibleCount(60);
              }}
            >
              {f}
              {f === "To check" ? ` (${pendingCount})` : ""}
            </button>
          ))}
        </div>
      </div>
      <p className="muted" role="status">
        {words.length.toLocaleString()}{" "}
        {words.length === 1 ? "match" : "matches"} in your saved library.
      </p>
      {words.length ? (
        <>
          {words.length > visibleWords.length && (
            <p className="muted words-results-limit" role="status">
              Showing {visibleWords.length.toLocaleString()} of{" "}
              {words.length.toLocaleString()} matches.
            </p>
          )}
          <div className="word-grid">
            {visibleWords.map((w) => (
              <div key={w.id}>
                <WordTile word={w} data={data} speak={speak} expanded={false} />
                <div className="entry-approval">
                  {w.reviewStatus === "pending" ? (
                    <>
                      <span className="word-card-label">
                        Suggestion · not a flashcard yet
                      </span>
                      <Button
                        variant="secondary"
                        onClick={() => {
                          update((s) => approveEntry(s, w.id));
                          notify("Flashcard saved for your personal practice.");
                        }}
                      >
                        Make flashcard <Icon name="plus" size={16} />
                      </Button>
                    </>
                  ) : (
                    <span className="word-card-saved">
                      <Icon name="check" size={16} /> Flashcard saved
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
          {words.length > visibleWords.length && (
            <div className="words-show-more">
              <Button
                variant="secondary"
                onClick={() => setVisibleCount((count) => count + 60)}
              >
                Show more words
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="empty-state">
          <Icon name="book" size={32} />
          <h2>
            {query
              ? "No matching words yet."
              : filter === "To check"
                ? "Nothing waiting for your check."
                : "A little room for new words."}
          </h2>
          <p>
            {query
              ? "This searches your saved library, not every Arabic word. Add your own word and meaning, or ask Noor for an explanation."
              : "Add words to your library, or choose All words to browse suggestions."}
          </p>
          {query.trim() && (
            <Button onClick={() => openWordForm(query)}>Add this word</Button>
          )}
          {query.trim() && (
            <Button onClick={() => requestLookup(query)}>
              Ask Noor about this word
              <Icon name="arrow" size={17} />
            </Button>
          )}
        </div>
      )}
    </>
  );
}
