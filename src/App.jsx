import { apiFetch } from "./api.js";
import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import { Icon } from "./icons.jsx";
import { defaults, loadStateResult, recoverState } from "./storage.js";
import { persistStateIfCurrent, readStorageEvent } from "./storage-sync.js";
import { getSelectedCollection, getWords } from "./content.js";
import {
  mergeClassVocabulary,
  withClassVocabularyPlacements,
} from "./class-vocabulary-update.js";
import { Brand } from "./components/ui.jsx";
import { Lesson } from "./pages/Lesson.jsx";
import { Practice } from "./pages/Practice.jsx";
import { WordReview } from "./pages/WordReview.jsx";
import { Words } from "./pages/Words.jsx";
import { Talk } from "./pages/Talk.jsx";
import { Settings } from "./pages/Settings.jsx";
import { Verbs } from "./pages/Verbs.jsx";
import { useTutorVoice } from "./voice.js";
import { useAccountSync } from "./account-sync.js";
import { defaultWordScope, notionVocabularyId } from "./word-organization.js";
import { studentBuild } from "./app-config.js";
import { studentStudyIndex } from "./student-vocabulary.js";
import { createWordReview, wordReviewInProgress } from "./word-review.js";
const liveEnabled =
  !studentBuild && import.meta.env.VITE_ENABLE_LIVE !== "false";
const LiveConversation = liveEnabled
  ? React.lazy(() => import("./pages/LiveConversation.jsx"))
  : null;

const nav = [
  ["practice", "leaf", "Practice"],
  ["words", "book", "Words"],
  ...(studentBuild ? [] : [["talk", "chat", "Chat"]]),
  ...(liveEnabled ? [["live", "phone", "Live"]] : []),
];
const practiceViews = new Set(["practice", "verbs", "review", "lesson"]);
const isNavActive = (id, view) =>
  view === id || (id === "practice" && practiceViews.has(view));
const validViews = new Set([
  ...nav.map((n) => n[0]),
  "settings",
  "verbs",
  "lesson",
  "review",
]);
function currentView(wordReview) {
  const hash = location.hash.slice(1);
  if (hash !== "practice" && validViews.has(hash)) return hash;
  return wordReviewInProgress(wordReview) ? "review" : "practice";
}
export function App({ store, initialBoot, account = { mode: "local" } }) {
  const [boot] = useState(() => initialBoot ?? loadStateResult(store));
  const [storageStatus, setStorageStatus] = useState(boot.status);
  const [recoveryRaw, setRecoveryRaw] = useState(boot.raw);
  const [unsaved, setUnsaved] = useState(false);
  const [tabConflict, setTabConflict] = useState(false);
  const [view, setView] = useState(() => currentView(boot.state.wordReview)),
    [data, setData] = useState(boot.state),
    [toast, setToast] = useState("");
  const [health, setHealth] = useState({ mode: "loading" });
  const [voiceHealth, setVoiceHealth] = useState(
    studentBuild
      ? { mode: "browser", provider: "browser" }
      : { mode: "loading" },
  );
  const [lookupDraft, setLookupDraft] = useState("");
  // Open text/notes drafts stay in memory when switching pages; never exported.
  const [chatDraft, setChatDraft] = useState("");
  const [chatNotesDraft, setChatNotesDraft] = useState(null);
  const [materialRequested, setMaterialRequested] = useState(false);
  const [wordFormRequested, setWordFormRequested] = useState(false);
  const [wordScope, setWordScope] = useState(defaultWordScope);
  const [grammarTopic, setGrammarTopic] = useState("");
  const [requestedVerb, setRequestedVerb] = useState("");
  const [studyIndex, setStudyIndex] = useState(studentStudyIndex);
  const [classUpdate, setClassUpdate] = useState(null);
  const localClass =
    !studentBuild && account.mode === "local" ? classUpdate : null;
  const scopedStudyIndex = useMemo(
    () =>
      withClassVocabularyPlacements(
        studyIndex,
        data.entries,
        data.collections,
        localClass?.vocabulary,
      ),
    [studyIndex, data.entries, data.collections, localClass],
  );
  const hasClassWords = useMemo(
    () =>
      !studentBuild &&
      data.entries.some(({ source }) =>
        [notionVocabularyId, "silsilat-class-vocabulary"].includes(source.id),
      ),
    [data.entries],
  );
  const studyLoading =
    account.mode === "local" && hasClassWords && studyIndex === null;
  const previousView = useRef(view);
  const dataRef = useRef(data);
  dataRef.current = data;
  const storageSync = useRef({
    raw: boot.raw,
    saved: boot.state,
    pending: false,
    blocked: false,
    revision: 0,
  });
  const dataRevision = storageSync.current.revision;
  useLayoutEffect(() => {
    const theme = data.preferences.darkMode ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#151a17" : "#faf9f6");
  }, [data.preferences.darkMode]);
  const adoptSavedState = useCallback((result) => {
    storageSync.current = {
      raw: result.raw,
      saved: result.state,
      pending: false,
      blocked: false,
      revision: storageSync.current.revision + 1,
    };
    dataRef.current = result.state;
    setData(result.state);
    setStorageStatus(result.status);
    setRecoveryRaw(null);
    setUnsaved(false);
    setTabConflict(false);
  }, []);
  const saveSnapshot = useCallback(
    (snapshot, revision = storageSync.current.revision) => {
      if (
        storageSync.current.blocked ||
        snapshot !== dataRef.current ||
        revision !== storageSync.current.revision
      )
        return; // An older React effect cannot save after a refresh or queued edit.
      const result = persistStateIfCurrent(
        snapshot,
        storageSync.current.raw,
        store,
      );
      if (result.status === "saved") {
        storageSync.current.raw = result.raw;
        storageSync.current.saved = snapshot;
        storageSync.current.pending = false;
        setUnsaved(false);
      } else {
        storageSync.current.pending = true;
        setUnsaved(true);
        if (result.status === "changed") {
          storageSync.current.blocked = true;
          setTabConflict(true);
        } else if (["recovery", "unavailable"].includes(result.status)) {
          storageSync.current.blocked = true;
          setStorageStatus(result.status);
          setRecoveryRaw(result.raw);
        }
      }
    },
    [store],
  );
  useEffect(() => {
    const openingHash = `#${currentView(boot.state.wordReview)}`;
    if (location.hash !== openingHash)
      history.replaceState(history.state, "", openingHash);
    const h = () => {
      // Old Home/Journey links and empty/unknown hashes open the practice hub.
      if (!validViews.has(location.hash.slice(1)))
        history.replaceState(history.state, "", "#practice");
      setView(currentView());
    };
    h();
    addEventListener("hashchange", h);
    return () => removeEventListener("hashchange", h);
  }, [boot.state.wordReview]);
  useEffect(() => {
    const changed = (event) => {
      const result = readStorageEvent(
        event,
        storageSync.current.raw,
        storageStatus,
        store,
      );
      if (!result) return;
      if (["recovery", "unavailable"].includes(result.status)) {
        storageSync.current.blocked = true;
        setStorageStatus(result.status);
        setRecoveryRaw(result.raw);
        return;
      }
      if (
        result.raw === null ||
        storageSync.current.blocked ||
        storageSync.current.pending ||
        dataRef.current !== storageSync.current.saved
      ) {
        // Keep the local candidate for export rather than dropping either save.
        storageSync.current.blocked = true;
        setTabConflict(true);
        setUnsaved(true);
        return;
      }
      adoptSavedState(result);
      setToast(
        "Learning data updated from another tab. Your drafts stay open.",
      );
    };
    addEventListener("storage", changed);
    return () => removeEventListener("storage", changed);
  }, [storageStatus, adoptSavedState, store]);
  useEffect(() => {
    if (
      ["recovery", "unavailable"].includes(storageStatus) ||
      tabConflict ||
      storageSync.current.blocked
    )
      return;
    if (
      data === storageSync.current.saved &&
      !storageSync.current.pending &&
      storageStatus !== "migrated"
    )
      return; // A remote refresh is not a new local save: no write ping-pong.
    saveSnapshot(data, dataRevision);
  }, [data, dataRevision, storageStatus, tabConflict, saveSnapshot]);
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => setToast(""), 4500);
      return () => clearTimeout(id);
    }
  }, [toast]);
  useEffect(() => {
    if (previousView.current !== view) {
      window.scrollTo(0, 0);
      document.querySelector("main")?.focus({ preventScroll: true });
      previousView.current = view;
    }
  }, [view]);
  const checkConnection = useCallback(async () => {
    setHealth({ mode: "loading" });
    try {
      const response = await apiFetch("/api/status", {
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error("Connection unavailable");
      const result = await response.json();
      if (!["preview", "live", "unavailable"].includes(result.mode))
        throw new Error("Invalid status");
      setHealth(result);
    } catch {
      setHealth({ mode: "unavailable" });
    }
  }, []);
  const checkVoiceConnection = useCallback(async () => {
    setVoiceHealth({ mode: "loading" });
    try {
      const response = await apiFetch("/api/voice/status", {
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw new Error("Voice unavailable");
      const result = await response.json();
      if (!["browser", "live", "unavailable"].includes(result.mode))
        throw new Error("Invalid voice status");
      setVoiceHealth(result);
    } catch {
      setVoiceHealth({
        provider: "gemini",
        mode: "unavailable",
        error:
          "The voice connection could not be checked. Try again in Settings.",
      });
    }
  }, []);
  useEffect(() => {
    if (!studentBuild) checkConnection();
  }, [checkConnection]);
  useEffect(() => {
    if (!studentBuild) checkVoiceConnection();
  }, [checkVoiceConnection]);
  useEffect(() => {
    if (account.mode !== "local" || !hasClassWords) return;
    const controller = new AbortController();
    apiFetch("/api/vocabulary/study-details", {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (controller.signal.aborted) return;
        const entries =
          payload?.version === 1 && Array.isArray(payload.entries)
            ? payload.entries
            : [];
        setStudyIndex(new Map(entries.map((entry) => [entry.id, entry])));
      })
      .catch(() => {
        if (!controller.signal.aborted) setStudyIndex(new Map());
      });
    return () => controller.abort();
  }, [account.mode, hasClassWords]);
  const navigate = useCallback((v) => {
    if (currentView() === v) setView(v);
    else location.hash = v;
  }, []);
  const openGrammar = useCallback(
    (topic = "") => {
      setGrammarTopic(topic);
      navigate("verbs");
    },
    [navigate],
  );
  const openVerbStudy = useCallback(
    (verbId) => {
      setRequestedVerb(verbId);
      navigate("practice");
    },
    [navigate],
  );
  const consumeVerbRequest = useCallback(() => setRequestedVerb(""), []);
  const notify = useCallback((message) => setToast(message), []);
  const consumeLookupDraft = useCallback(() => setLookupDraft(""), []);
  const consumeMaterialRequest = useCallback(
    () => setMaterialRequested(false),
    [],
  );
  const requestMaterial = useCallback(() => {
    setMaterialRequested(true);
    navigate("words");
  }, [navigate]);
  const requestWord = useCallback(() => {
    setWordFormRequested(true);
    navigate("words");
  }, [navigate]);
  const consumeWordFormRequest = useCallback(
    () => setWordFormRequested(false),
    [],
  );
  const requestLookup = useCallback(
    (query) => {
      const term = String(query).trim().slice(0, 120);
      if (!term) return;
      setLookupDraft(
        `Explain the Arabic word or expression ${JSON.stringify(term)}. Give its meaning and one short fuṣḥā example with an English translation. If the spelling or meaning is ambiguous, ask me for context.`,
      );
      navigate("talk");
    },
    [navigate],
  );
  const requestCoaching = useCallback(
    (prompt) => {
      setLookupDraft(String(prompt).slice(0, 2000));
      navigate("talk");
    },
    [navigate],
  );
  const update = useCallback((patch, expected) => {
    const current = dataRef.current;
    if (expected && current !== expected) return false;
    const next = {
      ...current,
      ...(typeof patch === "function" ? patch(current) : patch),
    };
    storageSync.current.pending = true;
    storageSync.current.revision++;
    dataRef.current = next;
    setData(next);
    return true;
  }, []);
  useEffect(() => {
    if (studentBuild || account.mode !== "local") return;
    const controller = new AbortController();
    apiFetch("/api/study/class-update", {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (controller.signal.aborted || payload?.version !== 1) return;
        const current = dataRef.current;
        const patch = mergeClassVocabulary(current, payload.vocabulary);
        if (patch) update(patch, current);
        setClassUpdate(payload);
      })
      .catch(() => {
        // Older local servers and absent captures leave the base library usable.
      });
    return () => controller.abort();
  }, [account.mode, update]);
  const startWordReview = useCallback(
    (options) => {
      const wordReview = createWordReview(
        { ...dataRef.current, studyIndex: scopedStudyIndex },
        options,
      );
      update({ wordReview });
      navigate("review");
    },
    [navigate, scopedStudyIndex, update],
  );
  useEffect(() => {
    if (view === "review" && !data.wordReview && !studyLoading)
      startWordReview();
  }, [view, data.wordReview, studyLoading, startWordReview]);
  const getCurrent = useCallback(() => dataRef.current, []);
  const adoptAccountState = useCallback(
    (state) => {
      const result = persistStateIfCurrent(
        state,
        storageSync.current.raw,
        store,
      );
      if (result.status === "saved")
        adoptSavedState({ ...result, status: "ready" });
      else {
        setUnsaved(true);
        storageSync.current.blocked = true;
        setTabConflict(true);
      }
    },
    [store, adoptSavedState],
  );
  const accountSync = useAccountSync({
    account,
    store,
    data,
    getCurrent,
    adopt: adoptAccountState,
    update,
    blocked: ["recovery", "unavailable"].includes(storageStatus) || tabConflict,
    backupLocal: (state) =>
      exportData(
        JSON.stringify(state, null, 2),
        "noor-before-import-backup.json",
      ),
  });
  const speech = useTutorVoice({
    health: voiceHealth,
    notify,
    deviceVoicesOnly: studentBuild,
  });
  const speak = speech.speak;
  useEffect(() => {
    speech.stopSpeaking();
    if (view !== "talk") speech.cancelRecording();
  }, [view, speech.cancelRecording, speech.stopSpeaking]);
  function exportData(
    raw = JSON.stringify(data, null, 2),
    name = "arabic-companion-backup.json",
  ) {
    const url = URL.createObjectURL(
      new Blob([raw], { type: "application/json" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function resetData() {
    const next = defaults();
    if (!recoverState(next, store)) {
      setUnsaved(true);
      notify("Your original data is safe. The reset could not be saved.");
      return false;
    }
    adoptSavedState({
      state: next,
      status: "ready",
      raw: JSON.stringify(next),
    });
    window.speechSynthesis?.cancel();
    speech.stopSpeaking();
    speech.cancelRecording();
    notify(
      "Your learning space has been reset. The previous save was backed up locally.",
    );
    return true;
  }
  function retryStorage() {
    if (tabConflict) {
      const latest = loadStateResult(store);
      if (["unavailable", "recovery"].includes(latest.status)) {
        setStorageStatus(latest.status);
        setRecoveryRaw(latest.raw);
      } else if (latest.raw === null) {
        notify(
          "No saved version is available. Export this tab’s work before choosing a recovery action.",
        );
      } else {
        adoptSavedState(latest);
        notify(
          "The latest saved data is loaded. Your open drafts are unchanged.",
        );
      }
      return;
    }
    if (storageStatus === "unavailable") {
      const recovered = loadStateResult(store);
      setStorageStatus(recovered.status);
      setRecoveryRaw(recovered.raw);
      if (!["unavailable", "recovery"].includes(recovered.status)) {
        adoptSavedState(recovered);
      }
    } else saveSnapshot(data);
  }
  const collection = getSelectedCollection(data);
  const viewData = useMemo(() => {
    const view = { ...data, studyIndex: scopedStudyIndex };
    return { ...view, words: getWords(view, { all: true }) };
  }, [data, scopedStudyIndex]);
  const props = {
    data: viewData,
    book3Readings: localClass?.book3?.items,
    accountSync,
    update,
    navigate,
    notify,
    speak,
    speech,
    voiceHealth,
    checkVoiceConnection,
    health,
    checkConnection,
    requestLookup: studentBuild ? null : requestLookup,
    requestCoaching: studentBuild ? null : requestCoaching,
    requestMaterial,
    requestWord,
    startWordReview,
    openGrammar,
    grammarTopic,
    openVerbStudy,
    requestedVerb,
    consumeVerbRequest,
    studyLoading,
    wordScope,
    setWordScope,
    wordFormRequested,
    consumeWordFormRequest,
    materialRequested,
    consumeMaterialRequest,
    lookupDraft,
    consumeLookupDraft,
    chatDraft,
    onChatDraftChange: setChatDraft,
    chatNotesDraft,
    onChatNotesDraftChange: setChatNotesDraft,
    exportData: () => exportData(),
    resetData,
  };
  const notification = (
    <>
      <p className="visually-hidden" role="status">
        {toast}
      </p>
      {toast && (
        <div className="toast">
          <Icon name="spark" size={18} />
          <span aria-hidden="true">{toast}</span>
          <button onClick={() => setToast("")} aria-label="Dismiss notification">
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
    </>
  );
  const crossTabWarning = tabConflict && (
    <aside className="storage-warning" role="alert">
      <h2>Another tab changed your saved data</h2>
      <p>
        This tab’s changes are kept here but cannot overwrite the newer save.
        Export them before loading the latest saved data. Open drafts stay in
        place.
      </p>
      <button className="text-link" onClick={() => exportData()}>
        Export this tab’s work
      </button>
      <button className="text-link" onClick={retryStorage}>
        Load latest saved data
      </button>
    </aside>
  );
  if (liveEnabled && view === "live")
    return (
      <div className="live-app">
        {crossTabWarning}
        {(unsaved || ["recovery", "unavailable"].includes(storageStatus)) && (
          <aside className="live-save-warning" role="alert">
            Your conversation history may not save in this browser. Keep this
            tab open and export your learning data.
            <button className="text-link" onClick={() => exportData()}>
              Export learning data
            </button>
          </aside>
        )}
        <React.Suspense
          fallback={
            <main id="main" className="live-loading">
              Opening your conversation…
            </main>
          }
        >
          <LiveConversation {...props} />
        </React.Suspense>
        {notification}
      </div>
    );
  return (
    <div
      className={`app-shell${view === "review" ? " mobile-word-review" : ""}`}
    >
      <a
        className="skip-link"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
      <aside className="sidebar">
        <button
          className="brand-button"
          onClick={() => navigate("practice")}
          aria-label="Arabic Companion practice"
        >
          <Brand />
        </button>
        <nav aria-label="Main navigation">
          {nav.map(([id, icon, label]) => (
            <button
              key={id}
              onClick={() => navigate(id)}
              className={`nav-item ${isNavActive(id, view) ? "active" : ""}`}
              aria-current={isNavActive(id, view) ? "page" : undefined}
            >
              <Icon name={icon} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button
            className={`nav-item ${view === "settings" ? "active" : ""}`}
            onClick={() => navigate("settings")}
          >
            <Icon name="settings" />
            Settings
          </button>
          <p>Your pace. Your journey.</p>
        </div>
      </aside>
      <div className="mobile-brand">
        <button
          className="brand-button"
          onClick={() => navigate("practice")}
          aria-label="Arabic Companion practice"
        >
          <Brand />
        </button>
        <button
          className="avatar"
          onClick={() => navigate("settings")}
          aria-label="Open settings"
        >
          <Icon name="settings" size={20} />
        </button>
      </div>
      <div className="workspace">
        <header className="topbar">
          <div>
            <Icon name="chevron" size={15} />
            <span>
              {view === "verbs"
                ? "Practice / Grammar"
                : view === "review"
                  ? "Practice / Word review"
                  : view === "lesson"
                    ? "Practice / Lesson"
                    : nav.find((n) => n[0] === view)?.[2] || "Settings"}
            </span>
          </div>
          <button
            className="avatar"
            onClick={() => navigate("settings")}
            aria-label="Open settings"
          >
            <Icon name="settings" size={20} />
          </button>
        </header>
        <main id="main" tabIndex={-1}>
          {crossTabWarning}
          {((unsaved && !tabConflict) ||
            ["recovery", "unavailable"].includes(storageStatus)) && (
            <section className="storage-warning" role="alert">
              <h2>
                {storageStatus === "recovery"
                  ? "Your saved data needs attention"
                  : "Changes are not saved yet"}
              </h2>
              <p>
                {storageStatus === "recovery"
                  ? "The saved payload is preserved. Export your current work or the original save before choosing a recovery action."
                  : storageStatus === "unavailable"
                    ? "Browser storage is unavailable. Keep this tab open and export your work. Retrying will load the saved version if it becomes available, replacing temporary changes."
                    : "Keep this tab open. Export a backup or try saving again."}
              </p>
              <div className="recovery-actions">
                <button className="text-link" onClick={() => exportData()}>
                  Export current work
                </button>
                {recoveryRaw !== null && (
                  <button
                    className="text-link"
                    onClick={() =>
                      exportData(
                        recoveryRaw,
                        "arabic-companion-original-save.json",
                      )
                    }
                  >
                    Export original save
                  </button>
                )}
                {storageStatus !== "recovery" && (
                  <button className="text-link" onClick={retryStorage}>
                    Retry storage
                  </button>
                )}
                {storageStatus === "recovery" && (
                  <button
                    className="text-link"
                    onClick={() => {
                      if (
                        window.confirm(
                          "Back up the original save and start fresh? Export the original first if you need a separate copy.",
                        )
                      )
                        resetData();
                    }}
                  >
                    Back up and start fresh
                  </button>
                )}
              </div>
            </section>
          )}
          {view === "lesson" && (
            <section
              className="collection-picker"
              aria-label="Your current vocabulary collection"
            >
              <label htmlFor="collection-select">
                Practice collection
                <select
                  id="collection-select"
                  value={data.selectedSetId}
                  onChange={(e) => update({ selectedSetId: e.target.value })}
                >
                  {data.collections.map((set) => (
                    <option key={set.id} value={set.id}>
                      {set.title}
                    </option>
                  ))}
                </select>
              </label>
              <p>{collection.description}</p>
            </section>
          )}
          {view === "practice" && <Practice {...props} />}
          {view === "review" && <WordReview {...props} />}
          {!studentBuild && view === "talk" && <Talk {...props} />}
          {view === "words" && <Words {...props} />}
          {view === "lesson" && <Lesson key={data.selectedSetId} {...props} />}
          {view === "settings" && <Settings {...props} />}
          {view === "verbs" && <Verbs {...props} />}
        </main>
        <footer className="app-footer">
          <span />
          Built around what you’re learning.
          <span />
        </footer>
      </div>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {nav.map(([id, icon, label]) => (
          <button
            key={id}
            aria-label={label}
            aria-current={isNavActive(id, view) ? "page" : undefined}
            className={isNavActive(id, view) ? "active" : ""}
            onClick={() => navigate(id)}
          >
            <Icon name={icon} />
            <span>{id === "words" ? "Words" : label}</span>
          </button>
        ))}
      </nav>
      {notification}
    </div>
  );
}
