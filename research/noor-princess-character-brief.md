# Noor: production character handoff

This document describes the **optional traditional WebGL/GLB route**. The newer [live-image-avatar research](live-princess-avatar.md) identifies a streamed animated-video route that can provide the requested 3D-film appearance without commissioning this mesh. Do not present a custom 3D rig as the only way to animate Noor.

Status: approved visual direction; **the custom, actual 3D princess model and facial rig have not been secured**. The artwork preview is a raster concept, not a rigged character. Native live voice and after-call review are separate workstreams; neither supplies a facial rig.

## Approved appearance

Reference: [approved desktop concept](design/noor-live-desktop-concept.png).

Create an original, clearly adult Arab woman with warm olive skin, long dark wavy hair, expressive brown eyes, a modest sage gown with restrained gold embroidery, delicate gold jewellery and a small elegant crown. Personality: warm, elegant, playful and attentive. Preserve the mature facial proportions and polished animated-film appearance of the approved concept. No existing franchise likeness, schoolgirl styling or childlike proportions. Supply front, three-quarter and profile design views before final modelling.

## Mandatory actual 3D deliverables

- A textured, skinned humanoid GLB (or VRM 1.0 plus a documented loader requirement), editable source scene and textures. Include named head/neck/eyes/arms/hands bones and a stable neutral pose.
- A real deforming facial mesh: lips with believable closure, jaw movement, mouth interior, upper/lower teeth and tongue. Mouth corners and cheeks must deform without exposing holes or stretching the face unnaturally.
- Independent eyelid blinks, eye gaze, brows and subtle expression controls. Provide neutral, listening, thinking and speaking poses plus restrained idle motion.
- Documented ARKit-style facial targets and/or an explicit viseme mapping. Deliver the actual supported target names/ranges, neutral values and combination limits; do not label five vowel shapes as a complete consonant system. Confirm mouth-close, bilabial closure, lip rounding and labiodental contact visually.
- Small inspection clips showing each mouth/eye target alone and combined with a smile. Preserve face shapes through export; test the delivered browser asset, not only the authoring scene.

For synchronization, the rig must accept timed facial weights tied to the audio actually playing. Evaluate latency and interruption handling separately from geometry. Volume-driven jaw motion is only a baseline. Silence, cancellation and leaving the call must close the mouth and clear queued speech shapes. Do not promise accurate Fuṣḥā lip sync until evaluated with the chosen speech/animation pipeline.

## Initial web delivery targets

These are proposed acceptance targets, subject to measured quality/performance tradeoffs: at most approximately 70,000 visible triangles, 8 material groups, 2K texture maps, and a 10 MB compressed initial character payload. Prefer a detailed conversational bust with optional full-body LOD. Use baked detail and efficient hair geometry rather than many transparent layers. Retain morphs, skinning and required mouth geometry during optimization. Validate any mesh/texture compression with our Three.js loader. Measure frame time, GPU memory, loading and repeated mount/unmount on the target Mac and a representative mobile device; aim for stable 30 fps without running animation while hidden.

## Rights and acceptance

Record creator, source files, source URLs, revision and license text. Obtain explicit rights to modify, commercially display and distribute the model/textures inside a downloadable web/mobile app, including any third-party hair, clothing or animation components. Clarify exclusivity separately; an editable asset does not imply exclusive ownership. Preserve required notices and metadata. No purchase or external commission has been made.

Test close-up Fuṣḥā playback with sustained /a i u/, م/ب closures, ف lip contact, and phrases such as «صَبَاحُ الْخَيْرِ» and «أُرِيدُ أَنْ أَشْرَبَ الْمَاءَ». Review normal speed, slow playback, a smile while speaking, silence, interruption and resume. Check that the mouth closes before a pause, teeth do not penetrate lips, blinks preserve gaze, captions follow the real session and no expression remains stuck after cancellation. Approval requires a recording of the actual exported rig speaking; the concept image is not this evidence.

## Research constraints and rejected shortcut

[Meshy explicitly excludes facial-expression rigging](https://docs.meshy.ai/en/webapp/guides/3d-model/rigging). [Tripo](https://developers.tripo3d.com/en/models/rig) and [Rodin](https://docs.hyper3d.ai/en/api-specification/rigging) document skeleton generation, which does not establish delivery of speech blendshapes. A body auto-rig is insufficient.

[Avaturn T2](https://docs.avaturn.me/docs/integration/bodies/) documents animatable eyes/mouth, ARKit shapes and visemes; T1 has a static face. Its realistic/selfie workflow does not establish a design match. [Rapport custom uploads](https://www.rapport.cloud/pricing?hsLang=en) require an account/eligible plan and do not eliminate the original-character asset requirement.

The official [pixiv AvatarSample_B](https://github.com/pixiv/ChatVRM/tree/main/public) was downloaded only to a temporary folder and inspected: VRM 1.0, model 1.1, 54 humanoid bones, 57 facial morph targets, five vowel presets, three blink presets, separate eye bones, 18 material groups and 35,696 triangles. It has genuine facial controls but a highly stylized anime identity, purple hair/streaks, star accessories and a choker. **Reject as the final princess; palette changes cannot achieve the approved design.** No sample was copied into the project.

Its embedded metadata permits corporate commercial use, redistribution and modified redistribution, under VRM Public License 1.0 plus [pixiv sample conditions](https://vroid.pixiv.help/hc/en-us/articles/4402394424089-VRoidPreset-A-Z); it is not CC0. These permissions do not confer originality or exclusivity. [VRM's expression specification](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/expressions.md) also makes all preset expressions optional: inspect every delivered file rather than infer capabilities from its extension.

Research checked 2026-11-04. Next asset decision: secure a custom licensed model matching the approved concept, with the facial controls and browser evidence above.
