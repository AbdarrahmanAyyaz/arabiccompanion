import React, { useEffect, useState } from "react";
import { normalizeArabic } from "../data.js";
import {
  approveEntry,
  commitImport,
  getSelectedCollection,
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
}) {
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState(() =>
      data.entries.some(
        (entry) =>
          entry.reviewStatus === "pending" &&
          getSelectedCollection(data).entryIds.includes(entry.id),
      )
        ? "To check"
        : "All words",
    ),
    [adding, setAdding] = useState(false),
    [materialOpen, setMaterialOpen] = useState(
      () => getSelectedCollection(data).entryIds.length === 0,
    ),
    [staged, setStaged] = useState(null),
    [importPayload, setImportPayload] = useState(null),
    [importMethod, setImportMethod] = useState(""),
    [destinationId, setDestinationId] = useState(""),
    [importError, setImportError] = useState("");

  useEffect(() => {
    if (!materialRequested) return;
    setMaterialOpen(true);
    consumeMaterialRequest?.();
  }, [materialRequested, consumeMaterialRequest]);

  const collection = getSelectedCollection(data);
  const pending = data.entries.filter(
    (w) => collection.entryIds.includes(w.id) && w.reviewStatus === "pending",
  );
  const q = normalizeArabic(query);
  const words = (filter === "To check" ? pending : data.words).filter(
    (w) =>
      (filter !== "Needs review" || w.status === "Review") &&
      (filter !== "Practiced" || w.status === "Practiced") &&
      normalizeArabic(
        `${w.arabic} ${w.english} ${w.root} ${w.category} ${w.source?.locator ?? ""} ${w.usageNotes ?? ""}`,
      ).includes(q),
  );
  const visibleWords = words.slice(0, 60);
  function add(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      arabic = f.get("arabic").trim().normalize("NFC"),
      english = f.get("english").trim(),
      targetId = f.get("collection");
    if (!arabic || !english) return;
    if (
      data.entries.some(
        (w) =>
          w.arabic.normalize("NFC") === arabic &&
          w.english.toLowerCase() === english.toLowerCase(),
      )
    )
      return notify("That word and meaning are already in your collection.");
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
      collections: s.collections.map((c) =>
        c.id === targetId ? { ...c, entryIds: [...c.entryIds, id] } : c,
      ),
      selectedSetId: targetId,
    }));
    setAdding(false);
    setFilter("All words");
    setQuery("");
    notify("Your word is ready for personal practice.");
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
    setDestinationId("");
    setStaged(preview);
    setImportError("");
  }
  function changeDestination(event) {
    const id = event.target.value;
    setDestinationId(id);
    const target = data.collections.find((set) => set.id === id);
    const payload = target
      ? {
          ...importPayload,
          collection: {
            id: target.id,
            title: target.title,
            description: target.description,
          },
        }
      : importPayload;
    const preview = prepareImport(data, payload);
    setStaged(preview);
    setImportError(preview.summary ? "" : preview.errors.join(" "));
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
      update(patch);
      clearPreview();
      setMaterialOpen(false);
      setFilter("To check");
      setQuery("");
      notify(
        "Import complete. Check each new entry before using it in practice.",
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
        description="Add, manage and check words here. Choose Practice for exercises."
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
            onClick={() => setAdding(!adding)}
            aria-expanded={adding}
          >
            {adding ? "Close word form" : "Add a word"}
          </button>
        </div>
      </PageTitle>
      {adding && (
        <form className="add-word-form" onSubmit={add}>
          <label>
            Arabic word
            <input
              name="arabic"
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
            <input name="english" maxLength={120} required placeholder="word" />
          </label>
          <label>
            Save to collection
            <select name="collection" defaultValue={collection.id}>
              {data.collections.map((set) => (
                <option key={set.id} value={set.id}>
                  {set.title}
                </option>
              ))}
            </select>
          </label>
          <label className="review-confirm">
            <input type="checkbox" required />I have checked this word and its
            meaning for my practice.
          </label>
          <Button type="submit">
            Save word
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
              <label className="capture-field words-import-destination">
                Add to collection
                <select value={destinationId} onChange={changeDestination}>
                  <option value="">
                    {importPayload?.collection.title}{" "}
                    {data.collections.some(
                      (set) => set.id === importPayload?.collection.id,
                    )
                      ? "(source collection)"
                      : "(new collection)"}
                  </option>
                  {data.collections.map((set) => (
                    <option key={set.id} value={set.id}>
                      {set.title}
                    </option>
                  ))}
                </select>
              </label>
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
      {(pending.length > 0 || filter === "To check") && (
        <div className="words-review-next">
          <p>
            {data.words.length
              ? `${data.words.length} ${data.words.length === 1 ? "word is" : "words are"} ready for practice. Check the remaining suggestions whenever you’re ready.`
              : "Check at least one word below to start vocabulary review for this collection."}
          </p>
          {data.words.length > 0 && (
            <Button variant="secondary" onClick={() => navigate("review")}>
              Practice checked words <Icon name="arrow" />
            </Button>
          )}
        </div>
      )}
      <div className="word-toolbar">
        <label className="search-field">
          <Icon name="search" />
          <input
            aria-label="Search words or a lesson"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search words or a lesson…"
          />
        </label>
        <div className="filter-tabs" aria-label="Filter words">
          {["All words", "Needs review", "Practiced", "To check"].map((f) => (
            <button
              key={f}
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {f}
              {f === "To check" ? ` (${pending.length})` : ""}
            </button>
          ))}
        </div>
      </div>
      <p className="muted">
        {words.length}{" "}
        {filter === "To check"
          ? "entries to check"
          : words.length === 1
            ? "word ready for practice"
            : "words ready for practice"}{" "}
        in {collection.title}.
      </p>
      {words.length ? (
        <>
          {words.length > visibleWords.length && (
            <p className="muted words-results-limit" role="status">
              Showing {visibleWords.length} of {words.length} matches. Search
              words or a lesson to narrow the list.
            </p>
          )}
          <div className="word-grid">
            {visibleWords.map((w) => (
              <div key={w.id}>
                <WordTile
                  word={w}
                  data={data}
                  speak={speak}
                  expanded={filter === "To check"}
                />
                {filter === "To check" && (
                  <form
                    className="entry-approval"
                    onSubmit={(e) => {
                      e.preventDefault();
                      update((s) => approveEntry(s, w.id));
                      notify("Ready for your personal practice.");
                    }}
                  >
                    <label>
                      <input type="checkbox" required />I checked the Arabic,
                      meaning, and example.
                    </label>
                    <Button type="submit">Use for my practice</Button>
                  </form>
                )}
              </div>
            ))}
          </div>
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
              ? "Try another spelling or ask Noor for an AI explanation. Check the explanation before adding a word to your collection."
              : "Add words or choose another collection to get started."}
          </p>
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
