# AI Provider Integration Plan

Provider support is capability-based and credential-gated. The UI must distinguish **available**, **not configured**, **temporarily unavailable**, and **unsupported**.

## Local / self-hostable components
- **FFmpeg / FFprobe:** media metadata, proxy creation, audio extraction, frame extraction, concatenation, subtitles, and final export. CPU/memory/disk limits must be enforced.
- **MediaPipe:** client-side or worker-side face/person detection where supported. Detection is not identity recognition.
- **Whisper-compatible ASR:** speech transcription and timestamps; use a real configured local or hosted inference endpoint.
- **Pose estimation:** extract timestamped skeleton/keypoint sequences for action summaries; validate multi-person tracking and occlusion cases.
- **Scene detection:** use frame-difference/shot-boundary tooling and persist timecodes.

Local models are not automatically “free”: compute, storage, bandwidth, and cold-start costs still apply. Browser-side inference can reduce server cost but must be tested on iPhone memory and thermal limits.

## Hosted generation adapters
### Kling Motion Control
Implement only through an authorized, documented API or an explicitly supported integration channel. Adapter responsibilities: credential check, input validation, reference video/image upload, motion-control submission, provider job ID, polling/webhook, result download, and cost/status reporting.

### Seedance
Use the same adapter contract, but keep model/version, region, duration, aspect ratio, resolution, and reference input constraints in provider capability metadata. Do not assume an endpoint, public API, free quota, or supported feature without current provider documentation.

### Other providers
Add image-to-video, text-to-video, voice synthesis, and avatar providers as independent adapters. One provider failure must not break the rest of the studio.

## Credentials and safety
- Provider secrets are stored only in server-side secret storage.
- Do not ask users to paste keys into client-side code or commit secrets to Git.
- Voice cloning and likeness recreation require documented permission from the voice/likeness owner.
- Every generation request stores consent references, input asset IDs, prompt version, provider/model version, and result provenance.
- Provider health checks must not create billable generation jobs.
- A “free” filter may list only providers whose current documented quota/pricing is known; mark unknown pricing as unknown, never as free.

## Acceptance tests per provider
1. Missing credentials -> UI shows not configured; API rejects before enqueue.
2. Invalid inputs -> validation error with no provider charge.
3. Authorized test request -> real provider job ID is stored.
4. Polling/webhook -> normalized state transitions are idempotent.
5. Completed job -> output is downloaded/verified and plays in iOS Safari.
6. Failure/timeout/cancel -> clear error, bounded retry, no duplicate paid submission.

## Current official API adapter implementation (2026-12)

The repository now contains server-side request adapters and mocked contract tests:
- `apps/api/src/providers/kling.mjs`: Kling 3.0 Motion Control task submission (`POST /motion-control/kling-3.0`) and async task query (`GET /tasks?task_ids=...`).
- `apps/api/src/providers/seedance.mjs`: BytePlus ModelArk reference-to-video task submission (`POST /contents/generations/tasks`) and task query (`GET /contents/generations/tasks/{id}`).
- Credentials are read only from server environment variables. The adapters require HTTPS media URLs and never put keys in browser code.

Environment variables:
- `KLING_API_KEY` (required); `KLING_API_BASE_URL` (optional, defaults to the Singapore API host).
- `SEEDANCE_API_KEY` and `SEEDANCE_MODEL` (both required); `SEEDANCE_API_BASE_URL` (optional, defaults to the BytePlus ModelArk Southeast Asia API host).

Important capability distinction:
- Kling Motion Control is the primary candidate for the requested “replacement appearance + reference motion” workflow. The documented request requires a reference image and a motion video. Kling documents a 3-second minimum, up to 30 seconds when orientation follows the video (up to 10 seconds when following the image), and 100 MB maximum input video.
- Seedance is an alternative reference-to-video engine, not a guaranteed pixel-faithful face-swap engine. BytePlus documentation states that Dreamina Seedance 2.0/2.5 does not directly accept reference images or videos containing real human faces; portrait workflows must use the provider's authorized portrait-asset route where available. Do not route real-person face replacement to Seedance unless that specific workflow is approved and validated.

The API now exposes password-authenticated upload and job endpoints backed by PostgreSQL and S3-compatible object storage. A PostgreSQL `SKIP LOCKED` worker submits and polls Kling jobs and stores finished results. The website calls these endpoints when `VITE_API_BASE_URL` is configured. This code is not yet live because the separate Render API service, PostgreSQL database, private object bucket, session secrets, and Kling API credentials have not been provisioned. The current automated provider tests are mocked: they verify request shape and response normalization, but do not prove provider account access or create billable jobs. See [apps/api deployment guide](../apps/api/README.md).
