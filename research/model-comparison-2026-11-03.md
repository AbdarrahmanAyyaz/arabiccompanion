# Alternative models for Arabic Companion

Researched 2026-11-03 from provider documentation, publisher model cards and research authors. This is a shortlist for evaluation, not an inference benchmark. No new models were downloaded, no paid API calls were made, and the app's selected provider was not changed.

The goal is useful adult fuṣḥā practice soon: accurate meanings and forms, natural supportive conversation, correct use of class context, reasonable latency and manageable operating cost. The current Qwen 3.5 9B fails the recorded [teaching-quality checks](ai-evaluation.md).

## Recommendation after learner preferences

The learner confirmed that turn-based microphone interaction is acceptable for the first version and that quality takes priority over a fixed low monthly budget. This refines the implementation recommendation; the alternative-provider shortlist below remains useful for comparisons.

Start by qualifying **GPT-6 Astra as the shared text/voice tutor** through the existing OpenAI Responses integration. Use **GPT-Transcribe** for bounded push-to-talk recordings and audition **Gemini 3.8 Flash TTS** for Noor's spoken replies. This is a proposed three-stage stack, not a completed migration or a demonstrated Arabic winner. The preference answer is not authorization for an unbounded API bill.

The app should own one learner record and conversation history for both input modes. The speech model receives the answer to read, while the tutor receives selected class context and reference evidence. Keep pronunciation assessment separate: a plausible unvowelled transcript cannot establish whether a learner spoke the right vowels.

This starting choice follows the learner's quality-first preference and the app's existing integration. Astra must pass the actual class-pack checks before it is accepted; a stronger result from a comparison model can replace it. The speech voice likewise needs listening checks on marked forms and connected fuṣḥā sentences. Full-duplex calling can follow the validated daily learning loop.

Sources: [GPT-6 Astra](https://developers.openai.com/api/docs/models/gpt-6-astra), [recorded-speech transcription](https://developers.openai.com/api/docs/guides/speech-to-text), [Gemini TTS capabilities](https://aistudio.google.com/docs/models/gemini-3.8-flash-tts), [Standard Arabic speech support](https://aistudio.google.com/docs/speech-generation).

## Recommended hosted comparison

| Candidate                               | Verified facts                                                                                                                                                                                                                                                                                                                                | Role in our evaluation                                                                                                                                |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Sonnet 5.5 (`claude-sonnet-5-5`) | Current multilingual text/image model. Anthropic labels comparative latency fast. Standard price: $2 input / $10 output per million tokens. [Provider model comparison](https://platform.claude.com/docs/en/models/overview)                                                                                                                  | First non-OpenAI hosted candidate to test for the combined conversation/teaching task. This is a suitability judgment, not proven Arabic superiority. |
| Gemini 3.8 Flash (`gemini-3.8-flash`)   | Text output with text/image/audio/PDF inputs. Standard text pricing is $0.75 input / $3.75 output per million tokens through December 31, 2026; scheduled to become $1.50 / $7.50 on January 1, 2027. [Model](https://aistudio.google.com/docs/models/gemini-3.8-flash), [pricing](https://aistudio.google.com/docs/pricing#gemini-3.8-flash) | Lower-cost hosted comparator. Test whether it meets the same grammar and conversation bar before choosing on price.                                   |

For illustration only, 100 turns at 2,000 input and 300 **total billed output** tokens per turn would cost about $0.70 for Sonnet and $0.26 for Gemini at current standard rates. Longer history, additional reasoning output, audio and other services change the bill. These are arithmetic scenarios, not measured daily-use costs.

Gemini's free and standard paid tiers have different data-use terms: the pricing page marks free-tier content as used to improve products and standard paid-tier content as not used. The contributor tier differs again. Account eligibility and actual key/rate limits have not been checked. [Google pricing](https://aistudio.google.com/docs/pricing)

Gemini 3.8 Flash itself does not generate audio or support Live API sessions. A later voice implementation would use a separate Live or speech model. [Model capabilities](https://aistudio.google.com/docs/models/gemini-3.8-flash)

## Local candidates for the 48 GB Mac

| Candidate                 | Arabic evidence and size                                                                                                                                                                                                                                                                                                    | Practical caveat                                                                                                                                                                                                                                   |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jais 2 8B Chat            | Publisher describes Arabic/English training, MSA and dialects, an 8,192-token context and Apache 2.0 licensing. Publisher GGUF variants include Q4_K_M at 4.8 GiB and Q8_0 at 8.1 GiB. [Model card](https://huggingface.co/inception42/Jais-2-8B-Chat), [GGUF card](https://huggingface.co/inception42/Jais-2-8B-Chat-GGUF) | Strong Arabic-focused candidate, but the publisher repository is gated. The GGUF card notes GPU batch constraints for K-quants. Our 16K configuration/input budget must be adapted to its 8K window. No local compatibility or speed test has run. |
| Cohere Command R7B Arabic | Explicitly optimized for **Modern Standard Arabic and English**; about 8B total parameters and 128K context. Publisher reports Arabic instruction-following and grounded-answer evaluations. [Model card](https://huggingface.co/CohereLabs/c4ai-command-r7b-arabic-02-2025)                                                | Particularly relevant to the class-context requirement. CC-BY-NC-4.0 is a material constraint for a future commercial product; compatible quantization/runtime also needs verification. Scores do not establish accurate tashkeel or tutoring.     |
| Gemma 4 31B               | Google's multilingual generalist; publisher card lists Apache 2.0. Ollama lists 19–20 GB downloads, including a 19 GB MLX variant. [Google card](https://huggingface.co/google/gemma-4-31B), [Ollama variants](https://ollama.com/library/gemma4)                                                                           | A larger local comparison plausibly fits this Mac at a modest context, based on weight size and available memory. That is a capacity inference, not measured runtime RAM, speed or Arabic quality.                                                 |
| Qwen 3.6 27B              | Ollama lists 18–19 GB variants. Release notes emphasize agentic coding and reasoning-context improvements. [Ollama release/model page](https://ollama.com/library/qwen3.6)                                                                                                                                                  | Useful control against the existing Qwen family, but the advertised improvements are not evidence of better fuṣḥā teaching. Lower evaluation priority than an Arabic specialist and a different model family.                                      |

Aya Expanse 32B was also reviewed. It explicitly supports Arabic among 23 languages and has a hosted Chat API, but its noncommercial open-weight licence and overlap with the smaller Arabic-focused Cohere option make it a secondary candidate here. [Cohere Aya documentation](https://docs.cohere.com/docs/aya-expanse), [publisher overview/licences](https://cohere.com/models-overview)

## What the published evidence does not tell us

Anthropic's multilingual page reports Arabic results for earlier Claude models. They are translated-MMLU scores relative to English, not percentages of correct Arabic grammar, and cannot be assigned to Sonnet 5.5. [Multilingual evaluation details](https://platform.claude.com/docs/en/build-with-claude/multilingual-support)

Arabic benchmark authors also document translation, annotation and benchmark-quality problems. Broad knowledge rankings should not replace representative teaching checks. [TII's QIMMA methodology](https://huggingface.co/blog/tiiuae/qimma-arabic-leaderboard)

## Integration implications

The app currently supports OpenAI Responses and native Ollama. Claude needs a Messages API adapter. Gemini offers an OpenAI-compatible **Chat Completions** route; our current Responses implementation is not simply interchangeable with that example. The existing context packer, cancellation behavior, frontend and evaluation cases can be reused. [Google compatibility guide](https://aistudio.google.com/docs/openai), [Claude Messages guide](https://platform.claude.com/docs/en/build-with-claude/working-with-messages)

The hosted route still offers the quickest engineering path to a stronger comparison. My first alternative-provider comparison would be Sonnet 5.5 versus Gemini 3.8 Flash, alongside an OpenAI baseline. For a local trial, compare an Arabic specialist first; Jais has easier commercial licensing on paper, while Command R7B Arabic has the clearest explicit MSA focus. Neither has passed our actual checks yet.

## Selection gate

Use identical saved class context and a fresh set of at least 20 prompts across:

- Past/present/command forms, weak verbs, person/gender/number and compatible examples.
- Pronouns, vowel distinctions and ambiguous unvowelled words.
- Meaning versus lemma/form; prepositions and register.
- Negation and correction without inventing prior events.
- Natural short conversation, role-play and the requested support level.
- Honest source access and appropriate use of class vocabulary without forcing unrelated words.

Record raw replies, linguistic mistakes, response time and actual billed tokens separately. Repeat representative conversational and grammatical cases to catch inconsistency. Evaluate context-sensitive meanings with their sentences. Any material teaching error keeps that skill's acceptance gate open; software tests, parameter count and vendor scores are not a linguistic pass. Choose the lowest-cost candidate that meets the teaching and usability bar, then validate the five-minute learning loop in [vision-review.md](vision-review.md).
