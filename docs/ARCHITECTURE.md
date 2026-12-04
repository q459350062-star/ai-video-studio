# AI Video Studio — System Architecture

> Status: architecture baseline. This document describes the target system; it does not claim that external AI providers are already connected.

## 1. Product goal

Turn a user-supplied reference video into a structured, editable production plan and, when a real provider is configured, a newly generated video. The system is modular: every AI capability is an adapter with health checks, explicit availability, cost/limit metadata, and a real job result. No fake progress or simulated provider response is allowed.

## 2. Top-level workflow

1. **Ingest** — upload a video or import a permitted public URL; validate format, size, duration, rights/consent, and create a project.
2. **Media preparation** — probe metadata, extract a proxy, thumbnails, audio track, and timestamped keyframes.
3. **Reference library** — tag, search, group, and save videos, shots, characters, sounds, and user-created templates. “Viral” is a user-curated/editorial label, not an unsupported claim about platform-wide popularity.
4. **AI analysis** — detect scene boundaries, shots, people/faces, poses/motion, objects, camera movement, speech, music/sound events, subtitles, pacing, and visual style. Store time-coded observations with confidence and source.
5. **Creative rewrite** — generate a new concept, script, shot list, captions, prompts, and editable storyboard while retaining user-selected structural features. Require review before generation.
6. **Character & voice** — select a licensed/consented character reference; optional voice synthesis or cloning only for the user's own voice or a voice with documented permission. Include disclosure and provenance metadata.
7. **Motion & generation** — send approved reference frames/motion plus prompts to configured providers such as Kling Motion Control or Seedance. Provider availability is runtime-configured; never assume an undocumented public API or free tier.
8. **Post-production** — assemble clips, audio, subtitles, transitions, and overlays; run quality checks; export MP4 at supported resolutions.
9. **Delivery** — preview, download, retain, or delete the result and intermediate assets.

## 3. Application architecture

- **Web client (React/Vite/PWA):** iPhone Safari-first responsive UI, resumable upload, project timeline, storyboard editor, provider settings, job progress, preview and export.
- **API service (Node.js/TypeScript):** authentication/session, project CRUD, upload signing, provider registry, job creation/status, permissions, usage limits, webhooks, and audit events.
- **Job queue (Redis-compatible Key Value):** durable task dispatch, retries with backoff, idempotency keys, cancellation, and per-provider concurrency limits.
- **Workers:** separate media worker (FFmpeg/probing/keyframes), analysis worker, generation worker, and export worker. CPU/GPU-heavy work must not run in the web request process.
- **PostgreSQL:** users, projects, media metadata, analysis results, scripts, storyboard, provider jobs, usage, consent records, and audit trail.
- **Object storage:** original uploads, proxies, frames, generated clips, audio, and exports. Use signed URLs; do not put large media in Postgres or the web container filesystem.
- **Observability:** structured logs with job/project IDs, health endpoints, queue depth, failure codes, latency, provider cost/usage, and redacted secrets.

## 4. Logical modules

| Module | Input | Output | Acceptance condition |
|---|---|---|---|
| Video library | upload / permitted URL | indexed media item | metadata and thumbnail are persisted |
| Media pipeline | media item | proxy, audio, keyframes | reproducible timestamps and checksums |
| Scene analysis | keyframes/audio | shot and scene timeline | each observation has timecode/confidence |
| Face & person analysis | frames | face/person tracks | multiple people are tracked separately; no identity claims by default |
| Motion analysis | person tracks/frames | pose and motion timeline | timestamped motion segments and preview |
| Audio analysis | audio | transcript, speaker turns, sound events | language and confidence recorded |
| Script studio | analysis + user brief | script/storyboard/prompts | user can edit and approve |
| Character studio | consented references | character profile/assets | consent and provenance attached |
| Voice studio | authorized voice sample/text | speech audio | explicit authorization and disclosure |
| Motion provider | motion reference + character + prompt | generated clip | real provider job ID and output URL |
| Video generator | prompt/storyboard/assets | generated clips | provider status and output verified |
| Editor/export | clips/audio/subtitles | final MP4 | probe, duration, audio/video sync checks |
| Asset library | project outputs | searchable assets | access control and deletion support |

## 5. Provider adapter contract

Every external engine implements the same internal interface:

- `capabilities()`: supported tasks, input formats, duration/resolution limits, regions, pricing/quotas, and whether credentials are configured.
- `validate(input)`: reject unsupported or unsafe jobs before spending credits.
- `submit(input, idempotencyKey)`: return a real provider job ID.
- `getStatus(providerJobId)`: queued/running/succeeded/failed with normalized progress.
- `getResult(providerJobId)`: verified output metadata and asset references.
- `cancel(providerJobId)`: best-effort cancellation.
- `healthCheck()`: credential and endpoint check without generating billable media.

Provider adapters are isolated (for example `kling-motion`, `seedance`, `local-whisper`, `local-mediapipe`, `ffmpeg`). If official API access is unavailable, that capability is shown as “not configured”; do not scrape private endpoints, impersonate web sessions, or display a fake successful result.

## 6. Suggested repository layout

```text
/
  apps/
    web/                 # React/Vite client (existing face scanner becomes a tool)
    api/                 # HTTP API and auth
    worker/              # queue consumers
  packages/
    contracts/           # shared schemas and job types
    providers/           # provider adapters and registry
    media/               # ffmpeg/probe/frame utilities
    analysis/            # face, scene, pose, speech pipelines
    safety/              # consent, rights, moderation, retention
  infra/
    render.yaml          # new isolated Render Blueprint
  docs/
    ARCHITECTURE.md
    API.md
    PROVIDERS.md
  tests/
    unit/
    integration/
    e2e/
```

## 7. Core data model

- `users`: account and authentication metadata.
- `projects`: owner, title, status, settings, created/updated timestamps.
- `assets`: project, type, object key, MIME, duration, dimensions, checksum, retention state.
- `analysis_runs`: model/provider/version, status, timestamps, error.
- `observations`: analysis run, time range, kind, JSON payload, confidence.
- `person_tracks`: project, track key, time ranges, linked face crops; track keys are not real-world identities.
- `scripts` / `storyboards`: versioned editable creative outputs.
- `consents`: subject/voice authorization, scope, evidence reference, expiry/revocation.
- `provider_jobs`: provider, task, external ID, status, cost estimate/actual, output assets, failure code.
- `usage_events` / `audit_events`: quotas, cost, access, and sensitive actions.

## 8. API outline

- `POST /v1/projects`, `GET /v1/projects/:id`
- `POST /v1/projects/:id/assets/upload-session`, `POST /v1/assets/:id/complete`
- `POST /v1/assets/:id/analyze`, `GET /v1/analysis/:id`
- `POST /v1/projects/:id/scripts/generate`, `PATCH /v1/scripts/:id`
- `POST /v1/projects/:id/generation-jobs`, `GET /v1/jobs/:id`, `POST /v1/jobs/:id/cancel`
- `POST /v1/webhooks/providers/:provider`
- `GET /health/live`, `GET /health/ready`, `GET /v1/providers`

All endpoints require ownership checks. Upload completion verifies object size, MIME, checksum, and media probe result. Provider webhooks are signature-verified and idempotent.

## 9. Deployment topology (new resources only)

- Keep the existing GitHub Pages/Render static frontend independent during migration.
- Add a **new** Render API web service, a **new** background worker, a **new** PostgreSQL database, and a **new** Key Value instance, preferably in one region for private networking.
- Put media in external S3-compatible object storage; ephemeral Render disk is not a media archive.
- Use a separate Render Blueprint and separate service names/environment variables. Never edit, redeploy, suspend, or attach resources to the legacy `videohub-api-c0uf` service or unrelated downloader services.
- Start with a small API + worker configuration and scale only after measuring CPU, memory, queue latency, and media sizes. Free web instances are not suitable for sustained FFmpeg or AI inference workloads.

## 10. Security, rights, and privacy

- Validate uploads and URLs; enforce size/duration limits, MIME sniffing, malware scanning where available, and SSRF protections for URL import.
- Encrypt secrets; keep provider keys server-side; never ship them in browser bundles.
- Signed, short-lived object URLs; project-level authorization; deletion of originals/intermediates/exports.
- Require rights to reference media and explicit consent for face/voice likeness recreation. Block non-consensual impersonation and deceptive use; retain consent scope and revocation.
- Minimize face/voice data, set retention defaults, and provide delete/export controls.
- Never treat face detection as identity recognition.

## 11. Delivery plan and test gates

**Phase A — foundation:** monorepo boundaries, API contracts, database schema, object-storage adapter, queue, health/observability, responsive shell. Gate: clean install/build, API integration tests, auth/ownership tests, iPhone-width E2E.

**Phase B — media intelligence:** upload/resume, FFmpeg pipeline, keyframes, scene timeline, multi-person tracks, transcription and motion summaries. Gate: fixture videos with 1/2/3+ people, landscape/portrait, H.264/H.265 where supported, large/short files, retry/cancel tests.

**Phase C — creative tools:** searchable library, script rewrite, storyboard editor, prompt versioning, user approval. Gate: saved edits survive reload and are linked to source timecodes.

**Phase D — generation providers:** integrate only providers with documented, authorized API access and credentials; implement provider-specific contract tests and real non-billable health checks. Gate: test job reaches provider, receives a real job ID, completes, and returns a playable asset. Clearly show any provider not configured.

**Phase E — editor/export:** timeline assembly, audio/subtitle tracks, export presets, validation. Gate: FFprobe confirms codec, dimensions, duration, audio stream, and sync; output plays in iOS Safari.

**Release rule:** no feature is marked complete until its real end-to-end acceptance test passes. UI placeholders must say “not connected” rather than pretending to work.
