export const chapter = "Silsilat al-Lisān · Book 2 · Lesson 6";
export const initialNotes =
  "Current class: Book 2, Lesson 6 — Feelings (المشاعر). Practice أشعر بـ + a feeling noun, and أتمنى لك التوفيق. Use short fuṣḥā sentences and ask one question at a time. These are learning notes, not a complete textbook import.";
export const initialWords = [
  {
    id: "feel",
    arabic: "أَشْعُرُ",
    english: "I feel",
    root: "ش ع ر",
    example: "أَشْعُرُ بِالْفَرَحِ.",
    translation: "I feel joy.",
    category: "Feelings",
    status: "New",
  },
  {
    id: "happy",
    arabic: "سَعِيدٌ",
    english: "happy",
    root: "س ع د",
    example: "أَنَا سَعِيدٌ بِهَذَا الْيَوْمِ.",
    translation: "I am happy with this day.",
    category: "Feelings",
    status: "New",
  },
  {
    id: "hope",
    arabic: "أَمَلٌ",
    english: "hope",
    root: "أ م ل",
    example: "أَشْعُرُ بِالْأَمَلِ.",
    translation: "I feel hope.",
    category: "Feelings",
    status: "New",
  },
  {
    id: "wish",
    arabic: "أَتَمَنَّى",
    english: "I wish",
    root: "م ن ي",
    example: "أَتَمَنَّى لَكَ التَّوْفِيقَ.",
    translation: "I wish you success.",
    category: "Feelings",
    status: "New",
  },
  {
    id: "tired",
    arabic: "تَعَبٌ",
    english: "tiredness",
    root: "ت ع ب",
    example: "أَشْعُرُ بِالتَّعَبِ الْيَوْمَ.",
    translation: "I feel tired today.",
    category: "Feelings",
    status: "New",
  },
  {
    id: "worried",
    arabic: "قَلِقٌ",
    english: "worried",
    root: "ق ل ق",
    example: "أَنَا قَلِقٌ بِشَأْنِ الْاِمْتِحَانِ.",
    translation: "I am worried about the exam.",
    category: "Feelings",
    status: "New",
  },
  {
    id: "sad",
    arabic: "حَزِينٌ",
    english: "sad",
    root: "ح ز ن",
    example: "هُوَ حَزِينٌ الْيَوْمَ.",
    translation: "He is sad today.",
    category: "Feelings",
    status: "New",
  },
  {
    id: "enjoy",
    arabic: "أَسْتَمْتِعُ",
    english: "I enjoy",
    root: "م ت ع",
    example: "أَسْتَمْتِعُ بِتَعَلُّمِ الْعَرَبِيَّةِ.",
    translation: "I enjoy learning Arabic.",
    category: "Feelings",
    status: "New",
  },
  {
    id: "buy",
    arabic: "أَشْتَرِي",
    english: "I buy",
    root: "ش ر ي",
    example: "أَشْتَرِي كِتَابًا جَدِيدًا.",
    translation: "I buy a new book.",
    category: "Shopping",
    status: "New",
  },
  {
    id: "plan",
    arabic: "أُخَطِّطُ",
    english: "I plan",
    root: "خ ط ط",
    example: "أُخَطِّطُ لِلسَّفَرِ.",
    translation: "I am planning to travel.",
    category: "Future",
    status: "New",
  },
  {
    id: "rain",
    arabic: "مَطَرٌ",
    english: "rain",
    root: "م ط ر",
    example: "يَنْزِلُ الْمَطَرُ فِي الشِّتَاءِ.",
    translation: "Rain falls in winter.",
    category: "Weather",
    status: "New",
  },
  {
    id: "village",
    arabic: "قَرْيَةٌ",
    english: "village",
    root: "ق ر ي",
    example: "أَسْكُنُ فِي قَرْيَةٍ صَغِيرَةٍ.",
    translation: "I live in a small village.",
    category: "Places",
    status: "New",
  },
];
export const lessonSteps = [
  {
    title: "Meet the words",
    description: "Listen and connect each word to a feeling.",
  },
  {
    title: "Build a sentence",
    description: "Use أشعر بـ to say how you feel.",
  },
  {
    title: "Make it yours",
    description: "Recall a word, then try it with Noor.",
  },
];
export const levels = [
  {
    level: "A1",
    title: "Find your voice",
    description:
      "Introduce yourself, ask simple questions, and talk about daily life.",
  },
  {
    level: "A2",
    title: "Make connections",
    description:
      "Describe experiences, share plans, and navigate familiar situations.",
  },
  {
    level: "B1",
    title: "Tell your story",
    description:
      "Explain your thoughts and sustain a conversation on familiar topics.",
  },
  {
    level: "B2",
    title: "Express yourself",
    description:
      "Discuss ideas, understand richer texts, and speak with greater independence.",
  },
];
export {
  normalizeArabic,
  displayArabic,
  lexicalDuplicateKey,
} from "./arabic.js";
