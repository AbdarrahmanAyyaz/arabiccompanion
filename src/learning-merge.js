import { defaults, loadStateResult } from "./storage.js";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (value) =>
  value === undefined ? undefined : structuredClone(value);
const prefix = (a, b) =>
  a.length <= b.length && a.every((v, i) => same(v, b[i]));
const semanticFields = [
  "arabic",
  "english",
  "root",
  "example",
  "translation",
  "lemma",
  "partOfSpeech",
  "forms",
  "usageNotes",
];

export function readLearningBackup(value) {
  const raw = JSON.stringify(value);
  // Deterministic identity for reimporting the same legacy file, never a token.
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  if (value?.chat?.length && !value.chatSession)
    for (let i = 0; i < raw.length; i++) {
      const c = raw.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
  const result = loadStateResult(
    { getItem: () => raw },
    { id: `backup-legacy-${raw?.length ?? 0}-${h1 >>> 0}-${h2 >>> 0}`, now: 0 },
  );
  if (["recovery", "unavailable"].includes(result.status))
    throw new Error(result.error || "This is not a supported learning backup.");
  return result.state;
}

// Three-way merging never adds competing aggregate counters or infers deletions.
// Unresolved variants stay in the device cache and server revision history.
export function mergeLearningStates(base, device, account, resolutions = {}) {
  const b = base ?? defaults(),
    l = device,
    r = account ?? defaults();
  const conflicts = [];
  function pick(path, before, left, right) {
    if (same(left, right)) return clone(left);
    if (same(left, before)) return clone(right);
    if (same(right, before)) return clone(left);
    if (resolutions[path] === "device") return clone(left);
    if (resolutions[path] === "account") return clone(right);
    conflicts.push({ path, device: clone(left), account: clone(right) });
    return clone(right);
  }
  function keyed(path, before = [], left = [], right = [], combine) {
    const bm = new Map(before.map((v) => [v.id, v]));
    const lm = new Map(left.map((v) => [v.id, v]));
    const rm = new Map(right.map((v) => [v.id, v]));
    return [...new Set([...rm.keys(), ...lm.keys()])].map((id) => {
      const lv = lm.get(id),
        rv = rm.get(id),
        bv = bm.get(id);
      if (!lv || !rv) return clone(lv ?? rv);
      return combine
        ? combine(`${path}/${id}`, bv, lv, rv)
        : pick(`${path}/${id}`, bv, lv, rv);
    });
  }
  function round(path, before, left, right) {
    if (
      left &&
      right &&
      left.id === right.id &&
      same(left.taskIds, right.taskIds)
    ) {
      const lr = left.results ?? [],
        rr = right.results ?? [];
      if (prefix(lr, rr) && right.index >= left.index) return clone(right);
      if (prefix(rr, lr) && left.index >= right.index) return clone(left);
    }
    return pick(path, before, left, right);
  }
  const entries = keyed(
    "entries",
    b.entries,
    l.entries,
    r.entries,
    (path, before, left, right) => {
      if (same(left, right)) return clone(left);
      if (same(left, before)) return clone(right);
      if (same(right, before)) return clone(left);
      if (semanticFields.every((k) => same(left[k], right[k]))) {
        const latest =
          String(left.source?.revision ?? "") >
          String(right.source?.revision ?? "")
            ? left
            : right;
        const approval = (e) =>
          e
            ? { reviewStatus: e.reviewStatus, reviewedAt: e.reviewedAt }
            : undefined;
        const approved = pick(
          `${path}/approval`,
          approval(before),
          approval(left),
          approval(right),
        );
        return { ...clone(latest), ...approved };
      }
      return pick(path, before, left, right);
    },
  );
  const ids = new Set(entries.map((e) => e.id));
  const collections = keyed(
    "collections",
    b.collections,
    l.collections,
    r.collections,
    (path, before, left, right) => ({
      ...clone(right),
      title: pick(`${path}/title`, before?.title, left.title, right.title),
      description: pick(
        `${path}/description`,
        before?.description,
        left.description,
        right.description,
      ),
      entryIds: [...new Set([...right.entryIds, ...left.entryIds])].filter(
        (id) => ids.has(id),
      ),
    }),
  );
  const map = (key) =>
    Object.fromEntries(
      [
        ...new Set([
          ...Object.keys(r[key] ?? {}),
          ...Object.keys(l[key] ?? {}),
        ]),
      ].map((id) => {
        const left = l[key]?.[id],
          right = r[key]?.[id];
        return [
          id,
          left === undefined
            ? clone(right)
            : right === undefined
              ? clone(left)
              : pick(`${key}/${id}`, b[key]?.[id], left, right),
        ];
      }),
    );
  const progress = map("progress"),
    verbProgress = map("verbProgress");
  const count = (state) =>
    Object.values(state.progress ?? {}).reduce((n, p) => n + p.reviewCount, 0);
  const unmapped = pick(
    "reviews/unmapped",
    Math.max(0, b.reviews - count(b)),
    Math.max(0, l.reviews - count(l)),
    Math.max(0, r.reviews - count(r)),
  );
  let chat;
  if (same(l.chatSession, r.chatSession) && prefix(l.chat, r.chat))
    chat = { messages: clone(r.chat), session: clone(r.chatSession) };
  else if (same(l.chatSession, r.chatSession) && prefix(r.chat, l.chat))
    chat = { messages: clone(l.chat), session: clone(l.chatSession) };
  else
    chat = pick(
      "conversation",
      { messages: b.chat, session: b.chatSession },
      { messages: l.chat, session: l.chatSession },
      { messages: r.chat, session: r.chatSession },
    );
  let liveSessions = keyed(
    "liveSessions",
    b.liveSessions,
    l.liveSessions,
    r.liveSessions,
  );
  if (liveSessions.length > 8)
    liveSessions = pick(
      "liveSessions/retained-history",
      b.liveSessions,
      l.liveSessions,
      r.liveSessions,
    );
  let chatArchive = keyed(
    "chatArchive",
    b.chatArchive,
    l.chatArchive,
    r.chatArchive,
  );
  const activeId = chat.session?.id;
  const retainChat = (session, messages) => {
    if (!messages?.length) return;
    if (session?.id === activeId && prefix(messages, chat.messages)) return;
    const existing = chatArchive.find(
      (a) =>
        a.session?.id === session?.id &&
        a.id !== activeId &&
        prefix(a.messages, messages),
    );
    if (existing) {
      existing.messages = clone(messages);
      return;
    }
    if (
      chatArchive.some(
        (a) => same(a.session, session) && same(a.messages, messages),
      )
    )
      return;
    let id = `${session?.id ?? "legacy"}-merge-copy`,
      suffix = 1;
    while (id === activeId || chatArchive.some((a) => a.id === id))
      id = `${session?.id ?? "legacy"}-merge-copy-${++suffix}`;
    chatArchive.push({
      id,
      session: clone(session ?? null),
      messages: clone(messages),
      reason: "new-conversation",
      archivedAt: session?.startedAt ?? 0,
    });
  };
  const duplicates = chatArchive.filter((a) => a.id === activeId);
  chatArchive = chatArchive.filter((a) => a.id !== activeId);
  for (const a of duplicates) retainChat(a.session, a.messages);
  retainChat(l.chatSession, l.chat);
  retainChat(r.chatSession, r.chat);
  const state = {
    ...clone(r),
    version: 2,
    entries,
    collections,
    progress,
    verbProgress,
    reviews: Object.values(progress).reduce(
      (n, p) => n + p.reviewCount,
      unmapped,
    ),
    selectedSetId: collections.some((c) => c.id === l.selectedSetId)
      ? l.selectedSetId
      : collections[0]?.id,
    notes: pick("notes", b.notes, l.notes, r.notes),
    level: pick("level", b.level, l.level, r.level),
    preferences: Object.fromEntries(
      [
        ...new Set([
          ...Object.keys(r.preferences),
          ...Object.keys(l.preferences),
        ]),
      ].map((k) => [
        k,
        pick(
          `preferences/${k}`,
          b.preferences[k],
          l.preferences[k],
          r.preferences[k],
        ),
      ]),
    ),
    dailyPractice: round(
      "dailyPractice",
      b.dailyPractice,
      l.dailyPractice,
      r.dailyPractice,
    ),
    book2Practice: round(
      "book2Practice",
      b.book2Practice,
      l.book2Practice,
      r.book2Practice,
    ),
    wordReview: pick(
      "wordReview",
      b.wordReview ?? null,
      l.wordReview ?? null,
      r.wordReview ?? null,
    ),
    lessonStep: pick("lessonStep", b.lessonStep, l.lessonStep, r.lessonStep),
    lessonComplete: pick(
      "lessonComplete",
      b.lessonComplete,
      l.lessonComplete,
      r.lessonComplete,
    ),
    chat: chat.messages,
    chatSession: chat.session,
    chatArchive,
    liveSessions,
    importRuns: [
      ...new Map(
        [...r.importRuns, ...l.importRuns].map((v) => [
          JSON.stringify(v),
          clone(v),
        ]),
      ).values(),
    ],
  };
  if (!conflicts.length) readLearningBackup(state);
  return { state, conflicts };
}
