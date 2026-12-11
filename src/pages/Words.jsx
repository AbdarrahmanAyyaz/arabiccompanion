import React, { useEffect, useMemo, useState } from "react";
import {
  approveEntry,
  commitImport,
  filterLibraryWords,
  getLibraryWords,
  isFlashcard,
  prepareImport,
} from "../content.js";
import { Arabic, PageTitle, Button } from "../components/ui.jsx";
import { WordTile } from "../components/WordTile.jsx";
import { ReviewLength } from "../components/ReviewLength.jsx";
import { VocabularyCapture } from "../components/VocabularyCapture.jsx";
import { Icon } from "../icons.jsx";
import { studentBuild } from "../app-config.js";
import { reviewCardCount } from "../word-review.js";
import {
  defaultWordScope,
  lessonMaterials,
  matchesWordStudy,
  studyGroups,
  studyLessonLabel,
  studyTypes,
} from "../word-organization.js";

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
  openGrammar,
  openVerbStudy,
  materialRequested,
  consumeMaterialRequest,
  wordFormRequested,
  consumeWordFormRequest,
  startWordReview,
  studyLoading,
  wordScope,
  setWordScope,
}) {
  const { query, filter, group, lesson, topic, material, wordType } = wordScope;
  const [reviewLimit, setReviewLimit] = useState(
    data.wordReview?.origin === "words" ? data.wordReview.limit : 10,
  );
  const [adding, setAdding] = useState(false),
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
  const allWords = useMemo(() => getLibraryWords(data), [data]);
  const organizationOptions = useMemo(() => {
    const groups = new Set(group === "all" ? [] : [group]);
    const lessons = new Set(lesson === "all" ? [] : [Number(lesson)]);
    const topics = new Set(topic === "all" ? [] : [topic]);
    const materials = new Set(material === "all" ? [] : [material]);
    const types = new Set(wordType === "all" ? [] : [wordType]);
    for (const word of allWords) {
      for (const placement of word.study.placements) {
        groups.add(placement.group);
        if (placement.group !== group) continue;
        if (placement.lesson) lessons.add(placement.lesson);
        if (placement.topic) topics.add(placement.topic);
        if (
          placement.kind &&
          (lesson === "all" || placement.lesson === Number(lesson))
        ) {
          materials.add(placement.kind);
        }
      }
      if (matchesWordStudy(word.study, { group, lesson, topic, material }))
        types.add(word.study.type);
    }
    return {
      groups: Object.entries(studyGroups).filter(([value]) =>
        groups.has(value),
      ),
      lessons: [...lessons].sort((a, b) => a - b),
      topics: [...topics].sort((a, b) => a.localeCompare(b)),
      materials: Object.entries(lessonMaterials).filter(([value]) =>
        materials.has(value),
      ),
      types: Object.entries(studyTypes).filter(([value]) => types.has(value)),
    };
  }, [allWords, group, lesson, topic, material, wordType]);
  const words = useMemo(
    () => filterLibraryWords(allWords, wordScope),
    [allWords, wordScope],
  );
  const visibleWords = words.slice(0, visibleCount);
  const eligibleCount = words.filter(
    (word) => !word.study.archived && isFlashcard(word),
  ).length;
  const reviewCount = reviewCardCount(reviewLimit, eligibleCount);
  const filtersActive = Object.keys(defaultWordScope).some(
    (key) => wordScope[key] !== defaultWordScope[key],
  );

  function changeScope(patch, reset = false) {
    setWordScope((previous) => ({
      ...(reset ? defaultWordScope : previous),
      ...patch,
    }));
    setVisibleCount(60);
  }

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
      english = f.get("english").trim(),
      root = f.get("root").trim().normalize("NFC"),
      studySource = f.get("studySource").trim(),
      partOfSpeech = f.get("partOfSpeech");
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
          root,
          example: "",
          translation: "",
          category: studySource || "My additions",
          ...(partOfSpeech ? { partOfSpeech } : {}),
          reviewStatus: "personal",
          source: {
            id: "personal-notes",
            title: "My own notes",
            url: "",
            locator: studySource
              ? `Manually added and checked by me · ${studySource}`
              : "Manually added and checked by me",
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
    changeScope({ query: arabic }, true);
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
      changeScope({ filter: "To check" }, true);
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
        description={
          studentBuild
            ? "Search your class vocabulary, filter by book or lesson, or add your own flashcards."
            : "Find words from a book or lesson, then save the ones you want to practice."
        }
      >
        <div className="words-add-actions">
          <Button
            onClick={() => setMaterialOpen(!materialOpen)}
            aria-expanded={materialOpen}
            aria-controls="words-material"
          >
            <Icon name={materialOpen ? "close" : "plus"} />
            {studentBuild
              ? materialOpen
                ? "Close import"
                : "Import vocabulary"
              : materialOpen
                ? "Close material"
                : "Add material"}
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
          <label>
            Root <span>(if known)</span>
            <input
              name="root"
              maxLength={80}
              lang="ar"
              dir="rtl"
              placeholder="ك ت ب"
            />
          </label>
          <label>
            Book, lesson, or topic <span>(if known)</span>
            <input
              name="studySource"
              maxLength={160}
              placeholder="Book 2 · Lesson 6 · Feelings"
            />
          </label>
          <label>
            Word type <span>(if known)</span>
            <select name="partOfSpeech" defaultValue="">
              <option value="">Choose a type</option>
              {Object.entries(studyTypes)
                .filter(([value]) => value !== "unclassified")
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          <Button type="submit">
            Make flashcard
            <Icon name="check" />
          </Button>
        </form>
      )}
      {materialOpen && (
        <div id="words-material">
          {!studentBuild && (
            <VocabularyCapture onExtract={stagePayload} notify={notify} />
          )}
          <details
            className="words-advanced-import"
            open={studentBuild || undefined}
          >
            <summary>
              {studentBuild
                ? "Import a vocabulary file"
                : "Advanced · import vocabulary JSON"}
            </summary>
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
                {staged.summary.total} records · {staged.summary.new} new ·{" "}
                {staged.summary.enriched > 0 &&
                  `${staged.summary.enriched} with added details · `}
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
                disabled={
                  !staged.summary.new &&
                  !staged.summary.enriched &&
                  !staged.summary.unchanged
                }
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
      <section
        className="word-organization-filters"
        aria-label="Organize words"
        aria-busy={studyLoading}
      >
        <label>
          Book or source
          <select
            value={group}
            disabled={studyLoading}
            onChange={(event) =>
              changeScope({
                group: event.target.value,
                lesson: "all",
                topic: "all",
                material: "all",
                wordType: "all",
              })
            }
          >
            <option value="all">All books and sources</option>
            {organizationOptions.groups.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {!!organizationOptions.lessons.length && (
          <label>
            Lesson
            <select
              value={lesson}
              disabled={studyLoading}
              onChange={(event) =>
                changeScope({
                  lesson: event.target.value,
                  material: "all",
                  wordType: "all",
                })
              }
            >
              <option value="all">All lessons</option>
              {organizationOptions.lessons.map((number) => (
                <option key={number} value={number}>
                  {studyLessonLabel(group, number)}
                </option>
              ))}
            </select>
          </label>
        )}
        {!organizationOptions.lessons.length &&
          !!organizationOptions.topics.length && (
            <label>
              Topic
              <select
                value={topic}
                disabled={studyLoading}
                onChange={(event) =>
                  changeScope({
                    topic: event.target.value,
                    wordType: "all",
                  })
                }
              >
                <option value="all">All topics</option>
                {organizationOptions.topics.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          )}
        <label>
          Word type
          <select
            value={wordType}
            disabled={studyLoading}
            onChange={(event) => changeScope({ wordType: event.target.value })}
          >
            <option value="all">All types</option>
            {organizationOptions.types.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {(organizationOptions.materials.length > 1 || material !== "all") && (
          <label>
            Material
            <select
              value={material}
              disabled={studyLoading}
              onChange={(event) =>
                changeScope({
                  material: event.target.value,
                  wordType: "all",
                })
              }
            >
              <option value="all">All material</option>
              {organizationOptions.materials.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>
      {group === "book1" &&
        lesson === "13" &&
        organizationOptions.materials.some(([value]) => value === "dialogue") &&
        !organizationOptions.materials.some(
          ([value]) => value === "vocabulary",
        ) && (
          <p className="word-scope-note">
            Lesson 13 has dialogue and grammar examples. The vocabulary page is
            missing from the notes.
          </p>
        )}
      {wordType === "preposition" && (
        <p className="word-scope-note">
          <button
            className="text-link"
            onClick={() => openGrammar("book2-genitive-after-prepositions")}
          >
            Guide to nouns after prepositions ·{" "}
            <Arabic>الاِسْمُ الْمَجْرُورُ</Arabic>
          </button>
        </p>
      )}
      <div className="word-toolbar">
        <label className="search-field">
          <Icon name="search" />
          <input
            aria-label="Search all saved words"
            value={query}
            onChange={(event) => changeScope({ query: event.target.value })}
            placeholder="Search all saved words…"
          />
        </label>
        <div className="filter-tabs" role="group" aria-label="Filter words">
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
              onClick={() => changeScope({ filter: f })}
            >
              {f}
              {f === "To check" ? ` (${pendingCount})` : ""}
            </button>
          ))}
        </div>
      </div>
      <div className="words-review-next">
        <p role="status">
          {studyLoading ? (
            "Loading class details…"
          ) : (
            <>
              {words.length.toLocaleString()}{" "}
              {words.length === 1 ? "match" : "matches"} ·{" "}
              {eligibleCount.toLocaleString()} available for this review
              {!eligibleCount &&
                words.some(
                  (word) =>
                    word.reviewStatus === "pending" && !word.study.archived,
                ) &&
                ". Save a card below, then open My flashcards."}
            </>
          )}
        </p>
        {filtersActive && (
          <button className="text-link" onClick={() => changeScope({}, true)}>
            Clear filters
          </button>
        )}
        {reviewCount > 0 && (
          <div className="words-review-actions">
            <ReviewLength
              value={reviewLimit}
              available={eligibleCount}
              onChange={setReviewLimit}
              disabled={studyLoading}
            />
            <Button
              disabled={studyLoading}
              onClick={() =>
                startWordReview({
                  scope: wordScope,
                  limit: reviewLimit,
                  origin: "words",
                })
              }
            >
              Review {reviewCount.toLocaleString()}{" "}
              {reviewCount === 1 ? "card" : "cards"} from this selection
              <Icon name="arrow" />
            </Button>
          </div>
        )}
      </div>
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
                <WordTile
                  word={w}
                  data={data}
                  speak={speak}
                  scope={wordScope}
                  openVerbStudy={openVerbStudy}
                />
                <div className="entry-approval">
                  {w.study.archived ? (
                    <span className="word-card-label">
                      From superseded notes
                    </span>
                  ) : w.reviewStatus === "pending" ? (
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
                  ) : w.reviewStatus !== "rejected" ? (
                    <span className="word-card-saved">
                      <Icon name="check" size={16} /> Flashcard saved
                    </span>
                  ) : (
                    <span className="word-card-label">
                      Excluded from practice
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
                : filtersActive
                  ? "No words match these filters."
                  : "A little room for new words."}
          </h2>
          <p>
            {query
              ? requestLookup
                ? "Add your own word and meaning, or ask Noor for an explanation."
                : "Try another spelling or add the word and its meaning to your library."
              : filtersActive
                ? "Clear a filter to see more of your library."
                : "Add words to your library to start studying."}
          </p>
          {query.trim() && (
            <Button onClick={() => openWordForm(query)}>Add this word</Button>
          )}
          {query.trim() && requestLookup && (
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
