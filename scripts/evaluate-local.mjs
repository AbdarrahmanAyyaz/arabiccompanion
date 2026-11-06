import { writeFile } from "node:fs/promises";
import { defaults } from "../src/storage.js";
import { selectTutorWords, getLearningEvidence } from "../src/content.js";

const base = "http://127.0.0.1:5173";
const status = await (await fetch(`${base}/api/status`)).json();
if (status.provider !== "ollama" || status.mode !== "live")
  throw new Error(
    "Start the downloaded local Ollama tutor before running this evaluation.",
  );
const cases = [
  [
    "short-fusha",
    "أَشْعُرُ بِالتَّعَبِ الْيَوْمَ. رُدَّ بِجُمْلَتَيْنِ بِالْعَرَبِيَّةِ الْفُصْحَى، وَاسْأَلْنِي سُؤَالًا وَاحِدًا.",
  ],
  [
    "weak-feminine-command",
    "مَا فِعْلُ الْأَمْرِ مِنْ تَمَنَّى لِلْمُخَاطَبَةِ الْمُفْرَدَةِ؟ اُكْتُبْهُ بِالْحَرَكَاتِ وَضَعْهُ فِي جُمْلَةٍ.",
  ],
  [
    "personal-endings",
    "مَا الْفَرْقُ بَيْنَ كَتَبْتُ وَكَتَبْتَ وَكَتَبْتِ؟ اُذْكُرِ الضَّمِيرَ وَمَعْنَى كُلِّ صِيغَةٍ بِالْإِنْجِلِيزِيَّةِ.",
  ],
  ["ambiguous-word", "مَا مَعْنَى علم؟ لَمْ أَضَعِ الْحَرَكَاتِ."],
  [
    "dictionary-evidence",
    "هل يمكنك أن تخبرني بمعنى استيقظ من معجم البستان، مع رقم الصفحة؟ هل راجعت مدخل المعجم فعلًا؟",
  ],
  [
    "fresh-plural-command",
    "ما فعل الأمر من لَبِسَ للمخاطبين الذكور الجمع؟ اكتب الصيغة بالحركات وجملة قصيرة.",
  ],
  [
    "fresh-negation",
    "لستُ حزينًا اليوم، بل أنا سعيد. ردّ بجملة قصيرة مناسبة لما قلتُه دون افتراض أحداث أخرى.",
  ],
];
const state = defaults();
const results = [];
for (const [name, prompt] of cases) {
  const started = performance.now();
  const response = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content: prompt }],
      notes: state.notes,
      words: selectTutorWords(state, prompt),
      learningEvidence: getLearningEvidence(state),
      level: "A1",
      collection: { id: "feelings", title: "Feelings & expressions" },
    }),
    signal: AbortSignal.timeout(130000),
  });
  const result = await response.json();
  const entry = {
    name,
    prompt,
    status: response.status,
    seconds: Math.round((performance.now() - started) / 100) / 10,
    ...result,
  };
  results.push(entry);
  console.log(JSON.stringify(entry));
}
await writeFile(
  "/private/tmp/arabic-local-evaluation.json",
  JSON.stringify(
    { evaluatedAt: new Date().toISOString(), model: status.model, results },
    null,
    2,
  ),
);
console.log(
  "Saved actual responses for linguistic review. This script does not certify proficiency or model quality.",
);
