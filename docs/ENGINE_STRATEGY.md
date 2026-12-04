# AI Video Studio — Engine Strategy and Feasibility (2026-12)

## Executive decision

Do not make Hugging Face ZeroGPU hosting the only path. Keep the existing GitHub Pages app as the private-by-default preparation and project UI, and expose optional external inference demos as clearly labeled, user-initiated destinations. Do not upload media to third parties without an explicit click and a privacy warning.

For full-person replacement while preserving the source performance, evaluate **Wan-Animate / Wan2.2 Animate Character Swap** first. It is a better task match than a face-only swapper because it aims to replace the whole character while retaining body motion, facial expression, scene lighting and background integration. It is not a guaranteed exact identity lock, and multi-person segmentation/masking remains a hard problem.

## Candidate comparison

| Candidate | What it does well | Limits / decision |
|---|---|---|
| Wan2.2 Animate (Character Swap / Mix) | Full-character replacement; aims to retain body motion, facial expression and scene lighting. | Best initial fit. Community Spaces may use operator-funded DashScope APIs; availability and quotas are not guaranteed. Multi-person selection depends on mask support. |
| Wan-Animate-2 (14B) | Newer end-to-end character animation with identity/motion preservation; Apache-2.0 model card. | Official repo says default 720p setup is tuned for 8× A800 and 480p tested on 2× A800. Not a realistic self-host target on a free 5-minute/day ZeroGPU account. Keep as a future high-quality backend if grant/hardware becomes available. |
| FaceFusion / InsightFace family | Face-only replacement and restoration; more mature for face-focused workflows. | Does not replace clothing/body. Check every bundled model/weight license; some assets are non-commercial or otherwise restricted. Not the primary engine for whole-person replacement. |
| MuseTalk / LivePortrait | Useful optional facial reenactment or talking-head/lip-sync stages. | Not a whole-body character replacement engine. Treat as post-process/specialized modules, not the main pipeline. |

## Important infrastructure facts

- Free personal Hugging Face accounts can host up to two ZeroGPU Spaces only when the account is in good standing and at least 30 days old.
- The published free-account visitor quota is 5 GPU minutes per day; anonymous use is 2 minutes. This quota is shared at account level, not multiplied by creating primary and backup Spaces.
- The account's current Space creation attempt returned HTTP 402 because the account-age requirement was not met. The community grant request has been posted separately; approval is not guaranteed.
- Wan-Animate-2's official repository documents an 8× A800 default 720p configuration and a 2× A800 480p test. Diffusers documents that the transformer's weights and reference KV cache do not fit on one 80 GB card at default resolution without block offload. This is far beyond an ordinary free browser workflow.

## Current practical route (free-first)

1. Keep local browser video preview and face detection from 5 seconds onward. Do not upload the source video in this stage.
2. Let the user choose the target face locally and attach a reference photo.
3. Offer a clearly labeled external demo launch. The user must click to leave the site and upload the original video/reference image there themselves. Show the destination and explain that media leaves the device.
4. Start with a 2-second low-resolution sample in a community Wan2.2 Animate Character Swap Space. Verify the target mask, face, clothing, motion, background, audio and MP4 playback before trying a longer clip.
5. If a public Space is unavailable, show another manually selectable demo. Never auto-submit the same private video to several unrelated providers.
6. Keep an offline preparation export, but label it as JSON metadata and reference images—not a generated MP4.

## Why not silently integrate a public Space API?

A public Gradio endpoint can change its schema, queue, quota, hosting, or data retention without notice. Some community Wan2.2 Animate Spaces call DashScope with the operator's API key; that is not an official unlimited free API. An integration must first inspect the live Gradio API schema, verify a real request and playable output, and establish a reliable privacy/retention story. Until then, direct user-initiated launch is safer and more honest.

## Future owned inference architecture

When free community grant or other legitimate compute becomes available:

- Keep the browser client separate from inference.
- Use an authenticated API gateway and durable job queue; keep all provider tokens server-side.
- Make model adapters capability-based (whole-person replacement, face-only replacement, motion transfer, lip-sync, audio preservation).
- Run segmentation/mask editing before generation. For multi-person clips, require a user-confirmed person mask or tracked subject ID; never promise that approximate face position alone locks the selected person.
- Generate short chunks only if the model supports temporal continuity; otherwise process one continuous segment to avoid seams.
- Preserve the original audio track when video timing is unchanged; otherwise align audio to the final video timeline and verify sync.
- Export MP4/H.264 + AAC with FFprobe validation, non-zero duration, readable frames, expected dimensions/FPS, audio stream check, and a real Safari playback smoke test.
- Store consent/rights confirmation and generation provenance. Only process likenesses and voices with the subject's permission.

## Acceptance gate (must all pass before calling it a working generator)

- A real model/provider job ID exists (not a mock).
- The selected subject is replaced while other people remain intact.
- Motion and facial expressions remain coherent; no severe mask leakage or identity drift.
- Audio is present and synchronized.
- Output is a real MP4, not JSON renamed to .mp4.
- FFprobe and an actual iPhone Safari playback test pass.
- Provider cost/quota, upload destination, retention, and failure states are disclosed.

## Verified public demo shortlist

Checked on 2026-12-04:

- **Primary trial — alexnasa/Wan2.2-Animate-ZEROGPU:** Space page reported “Running on Zero”. Its app source loads Wan2.2-Animate-14B, provides Character Swap / Pose Retarget, and includes SAM2 point-based masking so the user can mark the intended subject. The interface offers low-resolution short clips; start with 2 seconds. The app extracts and remuxes source audio, but every output still needs playback and sync validation.
- **Alternative — IA7Cast/Wan2.2-Animate:** Space page reported “Running”. Its source uploads media to OSS and submits tasks to Alibaba DashScope using the Space operator's API key. This is a community convenience endpoint, not a guaranteed free or unlimited official API.
- **Alternative — tddandroid/Wan2.2-Animate:** Space page reported “Running”. Its source also uploads the image/video to OSS and calls the operator-configured DashScope API. Treat it as a fallback only; do not assume the visitor receives unlimited free generation.

A Space showing “Running” confirms the app is hosted, not that a specific generation request will succeed or that its operator quota is available. Recheck status and the current app's own notices before uploading.

## Correction and current implementation decision (2026-12-04)

The project now embeds the primary community Space directly in Step 5 using its public Gradio host:
`https://alexnasa-wan2-2-animate-zerogpu.hf.space/`.
The user must still upload the source video and reference image inside that third-party frame. The local face selection is not passed to the remote app. A separate-open link remains as fallback if the iframe is blocked by Safari or the host.

The primary Space's current source confirms:
- Default mode is Character Swap; Pose Retarget is a different task.
- Video duration selector is 2–20 seconds; start at 2 seconds.
- Low Res renders 360×640 portrait or 640×360 landscape; Medium Res is 480×832 or 832×480.
- The UI has an Advanced Masking dialog using SAM2 point prompts. Include points mark the target; Exclude points mark areas/persons to keep out of the mask.
- It extracts the source audio and remuxes it into the final MP4 with AAC when audio exists.
- It downloads model weights at startup (including the 14B Animate checkpoint) and has large/xlarge ZeroGPU functions. Its 2-second Low Res UI estimate is about 110 GPU seconds. The function requests a 55-second GPU duration with xlarge hardware; the exact quota multiplier/accounting is controlled by Hugging Face. Do not promise that every user can run it within their remaining daily quota.
- The Space is currently marked "Running on Zero" on its HF source page, but that does not guarantee a generation will complete.

Alternative quality/access:
- ModelScope lists an official Wan-AI/Wan2.2-Animate Studio; the project links it as an alternate entry, but its live generation availability must be checked by the user at opening time.
- IA7Cast is a community fallback. Its source uses OSS upload and operator-configured DashScope; do not describe it as guaranteed free.
- Removed tddandroid as a recommended fallback because current third-party evidence indicates its Space may be CPU Basic rather than a suitable 14B GPU runtime. Never present it as a reliable GPU path without re-verification.

Important: the current web app still has a local preparation workflow and an embedded third-party inference workspace. It is not a unified authenticated backend. The embed sends files to the Space only when the user uploads them within the embedded UI. No local face selection, face image or source video is silently transmitted.
