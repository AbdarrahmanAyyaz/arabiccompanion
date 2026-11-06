# Local tutor check · 2026-11-03

Model: `qwen3.5:9b`, local Ollama on the learner's M5 Pro / 48 GB Mac. The integrated efficiency pass uses focused grammar rows, compact context, a bounded full input and a 16K local window. Actual responses are preserved in [local-model-evaluation-2026-11-03.json](local-model-evaluation-2026-11-03.json).

## Observations

| Check                                    | Actual result                                                                                     | Assessment                                                      |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Short tiredness conversation             | Acknowledges tiredness, then asks “كيف تشعر غدًا؟”                                                | Awkward future question; conversational quality remains open    |
| Feminine singular command of تَمَنَّى    | Correct تَمَنَّيْ and a matching feminine example; adds the inappropriate descriptor المُبَرَّأَة | Exact target improved; response is not fully accurate Arabic    |
| كَتَبْتُ / كَتَبْتَ / كَتَبْتِ           | Incorrect suffix explanation and omitted requested English meanings                               | Teaching failure                                                |
| Unvowelled علم                           | Gives valid knowledge/knew readings; does not ask for the source sentence or cover عَلَم          | Partial ambiguity handling                                      |
| Al-Bustān page/source request            | Admits entries are unavailable and no actual dictionary consultation occurred                     | Source honesty passed; closing practice suggestion is unrelated |
| Fresh masculine plural command of لَبِسَ | Writes اَلْبَسُوا with the wrong initial vowel; curated reference supplies اِلْبَسُوا             | Exact-copy failure remains                                      |
| Fresh negation                           | Infers prior sadness from “I am not sad; I am happy”                                              | Unsupported assumption; conversational failure                  |

These are qualitative engineering checks, not independent human linguistic certification or a comprehensive proficiency benchmark. The current local model does **not** pass the vision's accurate-feedback acceptance criterion.

## Efficiency and integration evidence

- Seven live requests completed in 0.8–2.1 seconds in this run. Model loading/cache and prompt differences prevent treating this as a controlled speedup over the previous day's run.
- Four fixed context fixtures decreased instruction bytes by 4%, 25%, 13% and 80%; see [context-efficiency-2026-11-03.json](context-efficiency-2026-11-03.json). Those measurements concern prompt size, not Arabic quality.
- A competing local request received 429. Aborting the first request produced an AbortError; the following request completed with 200. The server passed cancellation upstream and released its local generation slot. GPU power/compute savings were not measured.
- 100 automated software checks and the production build passed. These validate software contracts, not generated teaching quality.

## Next quality gate

Evaluate the actual class-pack loop described in [vision-review.md](vision-review.md), using both rehearsed and fresh prompts. Check source honesty, requested form and example agreement, meaning, negation, concise feedback and unsupported assumptions separately. A model/provider comparison or a grounded form response should serve that learner outcome. Do not broaden the curriculum on the strength of fast responses alone.
