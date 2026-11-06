// Reference preferences do not imply full-text access.
export const tutorReferenceGuide = {
  language:
    "Contemporary fuṣḥā for an adult who already reads Arabic; no alphabet lessons by default.",
  dictionary: {
    title: "Al-Bustān (البستان) by Abd Allah al-Bustani",
    purpose:
      "Preferred lexical reference for roots and senses; distinguish historical/classical usage from contemporary everyday fuṣḥā.",
    access:
      "Two scanned PDFs acquired. No searchable dictionary entries or OCR excerpts are connected to the tutor yet.",
  },
  curriculum: [
    {
      title: "Miftāḥ al-ʿArabiyya (مفتاح العربية)",
      purpose:
        "Learning direction toward B2; full course text is not supplied.",
    },
    {
      title: "Silsilat al-Lisān (سلسلة اللسان)",
      purpose:
        "Class topics and learning direction; use actual supplied note excerpts, not imagined textbook pages.",
    },
  ],
  teaching:
    "Use current Notion/class notes for learning focus, reviewed records for specific grammatical facts, and recent conversation/review evidence to adapt support. Notes can contain mistakes. Do not equate notes with verified grammar.",
  evidence:
    "AI review is not human certification. Practice counts are not mastery or CEFR assessment. Do not imply complete books, ongoing Notion sync or a student's entire history are available.",
};

// Reference preferences are useful when asked about sources, not as a repeated
// disclaimer in ordinary conversation or an obstacle to teaching new words.
export function requestedReferenceGuide(query = "") {
  const plain = String(query)
    .normalize("NFKC")
    .replace(/[\u064b-\u065f\u0670]/g, "");
  if (
    !/(?:dictionary|lexicon|curriculum|which books|books (?:guide|do you|you use)|Al[-\s]?Bust[aā]n|Mift[aā][ḥh]|Silsilat|البستان|معجم|قاموس|مفتاح العربية|سلسلة اللسان|الكتب التي|أي الكتب|مصادرك|مراجعك)/iu.test(
      plain,
    )
  )
    return "";
  return `The learner's preferred lexical reference is ${tutorReferenceGuide.dictionary.title}. ${tutorReferenceGuide.dictionary.access}
Curriculum preferences: ${tutorReferenceGuide.curriculum.map((item) => item.title).join(" and ")}. Full book texts are not connected. These are preferences, not retrieved evidence; never claim you consulted them or invent quotations/pages.`;
}
