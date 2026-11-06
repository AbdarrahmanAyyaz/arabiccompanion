# Noor: live princess animation · 2026-11-04

The learner approved a separate hands-free screen, interruptions, an original clearly adult Arab princess with a polished animated-film appearance, the bright Gemini Live voice audition, and Sonnet feedback after the conversation. The approved appearance is in [the design concept](design/noor-live-desktop-concept.png).

## Connected prototype · 5 November 2026

The user approved cropping and uploading the existing design to their connected Anam account. The [prepared portrait](design/noor-princess-avatar-input.png) is an opaque 1152×1152 PNG with the full tiara and upper torso, without hands or interface text. Creation succeeded once, and the custom Noor avatar is selected in the local app configuration.

Two microphone-free checks used the actual production output adapter with the approved 5.77-second Gemini Zephyr clip. The remote stream contained live audio and video, advancing media time, facial animation, head movement and blinks. An eight-second AV sample was recorded; decoded remote audio correlated 0.952 with the supplied clip after alignment. This confirms preservation of the supplied voice, not precise phoneme alignment. Display resolution adapted from 576×384 to 1152×768 between sessions.

An interruption during confirmed audible speech immediately muted playback and cleared speaking/RMS state. A fresh sequence resumed audible speech, and stopping released both remote tracks. No microphone requests were made. The actual recorded animation was also checked inside the product's portrait-arch geometry; physical microphone/echo and a full learner conversation remain to be tested by the user.

The test exposed a session-cap mismatch: Anam's allowance starts before Gemini becomes ready. The adapter now tracks its own deadline, deducts setup time and reports normal expiry as a time limit. Early transport failures remain errors.

## Integration choice

Use **Anam's streamed avatar with our existing Gemini audio**. A traditional editable 3D mesh is not required for this route: the service creates moving video from compatible character imagery and supplied speech. It is not a rotatable GLB asset. The real output retains Noor's adult identity and sage/gold styling, with a more frontal and slightly more realistic face than the concept. [Supported character imagery](https://anam.ai/research), [custom avatars](https://anam.ai/docs/personas/avatars/custom-avatars).

Keep Gemini Live responsible for microphone input, dialogue and the approved voice. Send only Noor's output PCM to Anam using its current agent-audio input stream, with microphone input disabled in Anam. Play the returned synchronized audiovisual stream instead of duplicating the local Gemini playback. End each sequence, flush interruptions, and close both services on hangup. [Official audio-passthrough integration](https://anam.ai/docs/javascript-sdk/examples/custom-tts).

Anam's Free plan currently includes API access, custom avatars and 30 minutes monthly, with three-minute sessions. Starter is $12/month with 50 minutes and five-minute sessions; Explorer is $49/month with 250 minutes and ten-minute sessions. Gemini charges are separate. The user created and connected the account; no plan purchase was made by the agent. [Pricing](https://anam.ai/pricing).

The source should be a clear adult human-like portrait, square and at least 1152px. Preserve mode requires exactly 1152×1152 opaque static PNG, under 4.5MB. Avatar creation and uploads must be an explicit user action with a visible source preview. A provider can reject an image or alter its appearance during animation; neither the concept nor successful audio proves facial quality. [Source preparation and preserve mode](https://anam.ai/docs/personas/avatars/custom-avatars).

The hosted service's terms remain distinct from the SDK licence. Review provider terms for the intended educational-product deployment; its AUP describes business rather than personal/household use. Do not promise enterprise zero retention on a standard plan. [Terms](https://anam.ai/terms-of-service), [AUP](https://anam.ai/acceptable-use-policy).

## Alternatives checked by three agents

| Service           | Fit and constraint                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tavus Phoenix-4.5 | Explicit adult human-shaped cartoon/anime/animated-film image support and audio Echo with PCM24k and interruption events. Custom image creation is on the $59/month Starter plan; input image needs a URL available to the service for 24 hours. [Image requirements](https://docs.tavus.io/sections/faces/phoenix-45-image-requirements), [Echo](https://docs.tavus.io/sections/conversational-video-interface/echo-mode), [pricing](https://www.tavus.io/pricing). |
| Simli Trinity-2   | BYO PCM16k audio with synchronized video/audio and buffer clearing. Custom generation currently takes approximately four hours; custom avatars begin on Hobby at $10/month. Stylized compatibility was not explicitly established in the checked docs. [Creation](https://docs.simli.com/api-reference/trinity-2), [JavaScript SDK](https://docs.simli.com/api-reference/javascript), [pricing](https://www.simli.com/pricing).                                      |
| HeyGen LiveAvatar | Good external-audio interface, but current single-image guidance says to avoid cartoons/anime/illustrations. Its special character route requires more preparation and approval. [Creation guidance](https://help.heygen.com/en/articles/9612935-liveavatar-custom-liveavatar-creation-guide).                                                                                                                                                                       |

## Remaining acceptance

The real princess and approved voice have been tested together, including interruption and cleanup. A short recording and sampled frames show mouth changes and facial motion; they do not establish perfect Arabic visemes. Check longer Arabic conversations, mouth closure for ب/م, lip contact for ف, long vowels, pauses, reconnection and the user's actual microphone/echo behaviour. Vendor latency figures are not our measured end-to-end delay.

The conventional [rigged-character brief](noor-princess-character-brief.md) remains useful only if we later choose an editable, rotatable native 3D character.
