// Search, display, and lexical identity deliberately use different policies.
// Hamza/madda (U+0653 onwards) are spelling, not optional short vowels.
const OPTIONAL_VOWELS = /[\u064B-\u0652\u0670]/g;
const canonical = (text) => String(text ?? "").normalize("NFC");

export const displayArabic = (text, vowelMarks = true) => {
  const composed = canonical(text);
  return vowelMarks ? composed : composed.replace(OPTIONAL_VOWELS, "");
};

export const normalizeArabic = (text) =>
  String(text ?? "")
    .normalize("NFKC")
    .replace(OPTIONAL_VOWELS, "")
    .replace(/\u0640/g, "")
    .trim()
    .toLowerCase();

// A convenience check for personal additions, never a source/sense ID.
export const lexicalDuplicateKey = (arabic, english) =>
  JSON.stringify([
    canonical(arabic)
      .replace(/\u0640/g, "")
      .trim()
      .replace(/\s+/g, " "),
    canonical(english).trim().replace(/\s+/g, " ").toLowerCase(),
  ]);
