import { classNotionPage } from "./app-config.js";

// AI-reviewed starter metadata. This is not human verification or a textbook import.
export const pilotSource = {
  id: "class-notes-pilot",
  title: "Class notes · reviewed starter set",
  url: classNotionPage ? `https://www.notion.so/${classNotionPage}` : "",
  locator:
    "Starter vocabulary adapted from class notes; examples are authored practice, not textbook quotations.",
};

const reviewedAt = "2026-11-02";
const sourceFor = (locator) => ({
  ...pilotSource,
  locator: `${locator} Lexical cue adapted from the notes; example, English translation and grammatical enrichment are authored practice, not textbook quotations.`,
});

export const pilotMetadata = {
  feel: {
    lemma: "شَعَرَ",
    partOfSpeech: "verb",
    forms: [{ arabic: "يَشْعُرُ", label: "Present · he feels" }],
    source: sourceFor(
      "Book 2 (Preparatory) → Lesson 6: Feelings → Emotion Verbs (1st person), and ‘I feel X’ Construction.",
    ),
    reviewStatus: "ai-reviewed",
    reviewedAt,
    usageNotes:
      "أَشْعُرُ is first-person singular present, Form I, not Form IV. In this sense use بِـ before the feeling noun: أَشْعُرُ بِالْفَرَحِ. The noun after بِـ is genitive. First-person singular has the same form for male and female speakers.",
  },
  happy: {
    lemma: "سَعِيد",
    partOfSpeech: "adjective",
    forms: [
      { arabic: "سَعِيدَةٌ", label: "Feminine singular · nominative" },
    ],
    example: "أَنَا سَعِيدٌ الْيَوْمَ.",
    translation: "I am happy today.",
    source: sourceFor(
      "Book 2 (Preparatory) → Lesson 6: Feelings → Emotion Adjectives: سعيد / سعيدة, happy.",
    ),
    reviewStatus: "ai-reviewed",
    reviewedAt,
    usageNotes:
      "This entry teaches the adjective meaning ‘happy’, not the personal name or a separate ‘fortunate’ sense. Use أَنَا سَعِيدٌ for a male speaker and أَنَا سَعِيدَةٌ for a female speaker. The displayed ـٌ is a nominative ending, not part of the lemma.",
  },
  hope: {
    lemma: "أَمَل",
    partOfSpeech: "noun",
    forms: [{ arabic: "آمَال", label: "Plural" }],
    source: sourceFor(
      "Book 2 (Preparatory) → Lesson 6: Feelings → State Nouns: أمل, hope; Key Roots: أ م ل.",
    ),
    reviewStatus: "ai-reviewed",
    reviewedAt,
    usageNotes:
      "A masculine noun meaning ‘hope’. In أَشْعُرُ بِالْأَمَلِ, بِـ governs the genitive noun الْأَمَلِ. Keep it distinct from the verb أَمِلَ and any personal-name sense.",
  },
  wish: {
    lemma: "تَمَنَّى",
    partOfSpeech: "verb",
    forms: [{ arabic: "يَتَمَنَّى", label: "Present · he wishes" }],
    source: sourceFor(
      "Book 2 (Preparatory) → Lesson 6: Feelings → The Expression: أتمنى لك التوفيق; also Lesson 2: The Future → Vocabulary.",
    ),
    reviewStatus: "ai-reviewed",
    reviewedAt,
    usageNotes:
      "أَتَمَنَّى is first-person singular present, Form V. In أَتَمَنَّى لَكَ التَّوْفِيقَ, لَكَ identifies a male addressee; use لَكِ for a female addressee. التَّوْفِيقَ is the direct object. Its everyday sense here is ‘success’; religious context may add a sense of divinely granted success.",
  },
  tired: {
    lemma: "تَعَب",
    partOfSpeech: "noun",
    source: sourceFor(
      "Book 2 (Preparatory) → Lesson 6: Feelings → State Nouns: تعب, tiredness; ‘I feel X’ Construction.",
    ),
    reviewStatus: "ai-reviewed",
    reviewedAt,
    usageNotes:
      "This entry is the noun ‘tiredness’, not the adjective ‘tired’. أَشْعُرُ بِالتَّعَبِ الْيَوْمَ naturally means ‘I feel tired today’. The noun remains genitive after بِـ.",
  },
  worried: {
    lemma: "قَلِق",
    partOfSpeech: "adjective",
    forms: [{ arabic: "قَلِقَةٌ", label: "Feminine singular · nominative" }],
    source: sourceFor(
      "Book 2 (Preparatory) → Lesson 6: Feelings → Emotion Adjectives: قلق / قلقة, worried, anxious.",
    ),
    reviewStatus: "ai-reviewed",
    reviewedAt,
    usageNotes:
      "Use أَنَا قَلِقٌ for a male speaker and أَنَا قَلِقَةٌ for a female speaker. بِشَأْنِ introduces the matter causing concern. Keep the adjective separate from the noun قَلَق (anxiety).",
  },
  sad: {
    lemma: "حَزِين",
    partOfSpeech: "adjective",
    forms: [{ arabic: "حَزِينَةٌ", label: "Feminine singular · nominative" }],
    source: sourceFor(
      "Book 2 (Preparatory) → Lesson 6: Feelings → Emotion Adjectives: حزين / حزينة, sad; Key Roots: ح ز ن.",
    ),
    reviewStatus: "ai-reviewed",
    reviewedAt,
    usageNotes:
      "Masculine singular حَزِينٌ agrees with هُوَ. The feminine counterpart is هِيَ حَزِينَةٌ الْيَوْمَ. Keep the adjective separate from the noun حُزْن (sadness).",
  },
  enjoy: {
    lemma: "اِسْتَمْتَعَ",
    partOfSpeech: "verb",
    forms: [{ arabic: "يَسْتَمْتِعُ", label: "Present · he enjoys" }],
    source: sourceFor(
      "Book 2 (Preparatory) → Lesson 6: Feelings → Emotion Verbs (1st person): أستمتع, I enjoy.",
    ),
    reviewStatus: "ai-reviewed",
    reviewedAt,
    usageNotes:
      "أَسْتَمْتِعُ is first-person singular present, Form X. Use اِسْتَمْتَعَ بِـ; the example بِتَعَلُّمِ الْعَرَبِيَّةِ means ‘learning Arabic’. First-person singular is shared by male and female speakers.",
  },
  buy: {
    lemma: "اِشْتَرَى",
    partOfSpeech: "verb",
    forms: [{ arabic: "يَشْتَرِي", label: "Present · he buys" }],
    source: sourceFor(
      "Book 2 (Preparatory) → Lesson 1: Shopping → Vocabulary: أشتري, I buy.",
    ),
    reviewStatus: "ai-reviewed",
    reviewedAt,
    usageNotes:
      "أَشْتَرِي is first-person singular present, Form VIII. In أَشْتَرِي كِتَابًا جَدِيدًا, the direct object and its adjective are accusative. Depending on context, the present form can mean ‘I buy’ or ‘I am buying’.",
  },
  plan: {
    lemma: "خَطَّطَ",
    partOfSpeech: "verb",
    forms: [{ arabic: "يُخَطِّطُ", label: "Present · he plans" }],
    source: sourceFor(
      "Book 2 (Preparatory) → Lesson 2: The Future → Vocabulary: أخطط, I plan.",
    ),
    reviewStatus: "ai-reviewed",
    reviewedAt,
    usageNotes:
      "أُخَطِّطُ is first-person singular present, Form II; preserve its initial ḍamma and internal shadda. In this example خَطَّطَ لِـ introduces what is planned: أُخَطِّطُ لِلسَّفَرِ.",
  },
  rain: {
    lemma: "مَطَر",
    partOfSpeech: "noun",
    source: sourceFor(
      "Book 2 (Preparatory) → Lesson 3: Parts of the Year → Weather: مطر, rain; also Current Vocabulary.",
    ),
    reviewStatus: "ai-reviewed",
    reviewedAt,
    usageNotes:
      "A masculine noun meaning ‘rain’, rather than a conjugated verb meaning ‘it rains’. In يَنْزِلُ الْمَطَرُ فِي الشِّتَاءِ, الْمَطَرُ is the subject and الشِّتَاءِ is genitive after فِي.",
  },
  village: {
    lemma: "قَرْيَة",
    partOfSpeech: "noun",
    forms: [{ arabic: "قُرًى", label: "Plural" }],
    source: sourceFor(
      "Book 2 (Preparatory) → Lesson 5: Countryside & City → Countryside Words: قرية, village.",
    ),
    reviewStatus: "ai-reviewed",
    reviewedAt,
    usageNotes:
      "A feminine noun. In فِي قَرْيَةٍ صَغِيرَةٍ, noun and adjective are both feminine singular and genitive. The authored example means ‘I live in a small village’.",
  },
};
