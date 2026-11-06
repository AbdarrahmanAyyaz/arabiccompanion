# Starter corpus: language and provenance notes

2026-11-02. This bounded pass adds AI-reviewed linguistic metadata for the existing 12 starter entries. AI review is not human verification. No words from the books, Tatoeba or Kaikki were imported in this pass.

## Source actually examined

Fetched the Notion page [Fusḥā Arabic Vocabulary](https://www.notion.so/3dd2a61471dc81678298e00731a9c245), last edited 2026-10-28. Its Book 2 (Preparatory) headings explicitly contain the seed vocabulary: Shopping (buy), The Future (plan and wish), Parts of the Year (rain), Countryside & City (village), and Feelings (the other eight entries). Per-entry locators in `src/pilot-metadata.js` point to those headings, not invented textbook pages or block IDs.

The source supplies lexical cues and class context. The pilot's examples, English sentence translations, dictionary lemmas and grammatical notes are authored learning material. They must not be displayed as quotations from the textbook or as exact reproductions of the notes. Corrections do not modify the original Notion page.

The only example override is happy: أَنَا سَعِيدٌ الْيَوْمَ. / “I am happy today.” The previous sentence was grammatical but less useful as a simple everyday model. The other seed examples are suitable for this bounded practice loop. Masculine and feminine adjective/recipient variants are documented in usage notes; first-person singular verbs are shared by male and female speakers.

## Boundaries for teaching from the notes

- The root is a relationship, not the lexical entry or its meaning. أَشْعُرُ is a first-person Form I verb; initial hamza alone does not make it Form IV.
- Lexical internal vowels, shadda and optional display of final case endings need separate treatment. The nominal ending ـٌ is not part of an adjective or noun lemma.
- The notes' formula “أشعر بـ + noun with ال” describes the practiced examples, not a universal requirement that the noun be definite. Do not teach definiteness as a rule imposed by بِـ.
- The notes' categorical distinction between سَـ as near future and سَوْفَ as distant future is too strong as a general rule. Both mark future reference; context and discourse determine interpretation. This claim was not copied into seed metadata.
- Avoid inheriting unverified grammar generalizations elsewhere in the notes. For example, مُهَنْدِس, مُوَظَّف and مُدِير are not all instances of the active-participle pattern مُفَعِّل. The pilot contains none of those items.
- Keep the everyday meaning of التَّوْفِيق (“success”) available. A religious reading can be explained in its context rather than required for every use.

## Source suitability for the next milestone

- **Al-Bustan:** retain as a historical Arabic lexical reference. Filter historical, rare and specialist senses and author modern beginner examples separately. Scanned availability does not establish modern frequency, level or ready-to-use English translations. Begin with a small OCR and transcription pilot, not automatic release of thousands of entries.
- **Tatoeba:** useful candidate sentence pairs after fuṣḥā, spelling, agreement and translation checks. A direct translation link or approval flag cannot replace review. The previously identified زابونه سعيد. is rejected as supplied; any correction would be a separately attributed editorial derivative.
- **Kaikki / Wiktionary:** useful candidate lemma, sense and inflection structure. Filter dialect, personal-name and archaic records; verify generated form tags. Do not flatten every record with the same undiacritized spelling or root into one item.

The existing source and import-readiness reports remain the references for access and licensing status. This pass made no new claim that any external collection has been audited in full or cleared for product redistribution.
