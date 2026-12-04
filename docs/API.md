# API Contract Baseline

This is the planned v1 contract. Endpoints are specifications until implemented and deployed.

## Conventions
- Base path: `/v1`; JSON requests/responses unless upload is a signed object-storage transfer.
- Auth: secure session/JWT issued by the API; every resource lookup checks project ownership.
- IDs: opaque UUIDs. Times: ISO-8601 UTC. Long-running work returns `202 Accepted` and a job ID.
- Errors: `{ "error": { "code": "...", "message": "...", "requestId": "..." } }`.
- Idempotency: require `Idempotency-Key` for upload completion and job creation.
- Never expose provider credentials, private storage keys, or internal stack traces.

## Project and asset lifecycle

### POST /v1/projects
Request: `{ "title": "My video", "description": "" }`
Response: `{ "id": "...", "title": "...", "status": "created" }`

### POST /v1/projects/:projectId/assets/upload-session
Request: `{ "filename": "reference.mp4", "contentType": "video/mp4", "sizeBytes": 123456 }`
Response: `{ "assetId": "...", "uploadUrl": "...", "expiresAt": "..." }`
The upload URL is short-lived and scoped to one object. The API enforces maximum size and allowed content types.

### POST /v1/assets/:assetId/complete
Request: `{ "checksumSha256": "...", "sizeBytes": 123456 }`
Response: `{ "assetId": "...", "status": "validating" }`
The server verifies object metadata and probes the actual media before marking the asset ready.

## Analysis and creative work

### POST /v1/assets/:assetId/analyze
Request: `{ "tasks": ["scenes", "people", "motion", "transcript", "audio"], "language": "auto" }`
Response: `{ "analysisRunId": "...", "jobId": "...", "status": "queued" }`

### GET /v1/analysis/:analysisRunId
Response includes model versions, processing status, time-coded scenes, person tracks, motion segments, transcript segments, confidence, and warnings.

### POST /v1/projects/:projectId/scripts/generate
Request: `{ "analysisRunId": "...", "brief": "...", "tone": "comedic", "durationSeconds": 30 }`
Response: `{ "scriptId": "...", "jobId": "...", "status": "queued" }`
Generated text is a draft. The user must review and approve before any generation job is submitted.

### PATCH /v1/scripts/:scriptId
Updates the user's editable script/storyboard with version history.

## Provider generation

### GET /v1/providers
Returns provider name, supported capabilities, configured status, limits, and user-visible availability. Never returns secrets.

### POST /v1/projects/:projectId/generation-jobs
Request: `{ "provider": "kling-motion", "task": "motion-control", "scriptId": "...", "referenceAssetIds": ["..."], "settings": {} }`
Response: `{ "jobId": "...", "status": "queued", "estimatedCost": null }`
If provider credentials or required consent are missing, return a specific actionable error and do not enqueue.

### GET /v1/jobs/:jobId
Returns normalized state: `queued | validating | running | succeeded | failed | cancelled`, real progress when supplied by the provider, timestamps, safe error code, and output asset IDs.

### POST /v1/jobs/:jobId/cancel
Requests cancellation. Cancellation is best-effort and the final state must be confirmed.

### POST /v1/webhooks/providers/:provider
Verifies provider signature, deduplicates event IDs, and updates the job. Webhook payloads are never trusted without validation.

## Health
- `GET /health/live`: process is alive.
- `GET /health/ready`: database and queue dependencies are ready.
- `GET /metrics`: internal-only operational metrics; never expose publicly without protection.
