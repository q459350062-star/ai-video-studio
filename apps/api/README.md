# AI Video Studio API

This service is a private, credential-gated generation API. It is separate from the static website and does not modify the existing video-downloader services.

## Implemented endpoints

- `GET /health/live` — process liveness.
- `GET /health/ready` — live PostgreSQL, S3-compatible object-storage, and session-secret checks.
- `GET /v1/providers` — provider configuration status; secrets are never returned.
- `POST /v1/auth/login` — exchange the studio access password for an 8-hour signed session.
- `POST /v1/uploads` — create a short-lived S3-compatible presigned upload URL.
- `POST /v1/jobs` — validate uploaded objects and create a durable PostgreSQL queue record.
- `GET /v1/jobs/:id` — read job status and a short-lived result URL.

The worker claims jobs with PostgreSQL `FOR UPDATE SKIP LOCKED`, submits them to Kling Motion Control, polls the provider, downloads completed outputs into object storage, and marks jobs succeeded/failed. It avoids automatically resubmitting a task when the worker crashes during an uncertain provider submission, preventing accidental duplicate paid requests.

## Runtime configuration

Required for API readiness:

- `DATABASE_URL`: PostgreSQL connection string.
- `S3_ENDPOINT`: S3-compatible endpoint, e.g. Cloudflare R2 account endpoint.
- `S3_BUCKET`: private bucket name.
- `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`: bucket credentials with read/write access to this bucket.
- `STUDIO_ACCESS_PASSWORD`: private studio login password.
- `SESSION_SECRET`: random secret of at least 32 characters.
- `WEB_ORIGINS`: comma-separated allowed website origins. Defaults include the current GitHub Pages and Render static-site origins.

Kling generation:

- `KLING_API_KEY`: official Kling Open Platform API key.
- `KLING_API_BASE_URL`: optional; defaults to `https://api-singapore.klingai.com`.

Seedance:

- `SEEDANCE_API_KEY` and `SEEDANCE_MODEL` are recognized for provider status, but real-person replacement jobs are intentionally rejected. BytePlus documents that Seedance 2.0/2.5 cannot directly take reference images/videos containing real human faces; its authorized portrait-asset workflow has not been implemented here.

Optional:

- `PGSSLMODE=disable` only for a trusted local PostgreSQL network.
- `PG_POOL_SIZE` defaults to 5.
- `S3_REGION` defaults to `auto`.
- `S3_FORCE_PATH_STYLE` defaults to `true`.
- `RUN_INLINE_WORKER=true` starts the durable queue worker in the API process. Alternatively run `npm run worker` as a separate background worker.
- `VITE_API_BASE_URL` must be set at website build time to the deployed API origin.

## Local run

From the repository root:

```sh
npm install
npm --prefix apps/api start
```

Run a separate worker:

```sh
npm --prefix apps/api run worker
```

For a single-process test deployment set `RUN_INLINE_WORKER=true` on the API service.

## Render deployment shape

Create a **new** Render Web Service pointing at this repository (do not convert or modify the existing static site or any downloader service):

- Root directory: repository root
- Build command: `npm install`
- Start command: `npm --prefix apps/api start`
- Health check path: `/health/live`
- Set `RUN_INLINE_WORKER=true` for a one-service MVP, or deploy a separate Background Worker with start command `npm --prefix apps/api run worker`.
- Set all required environment variables above before expecting `/health/ready` to pass.

A free web instance can sleep when idle, so an inline worker is suitable only for low-volume testing while clients continue polling. A continuously available production worker may require a paid always-on instance. No Render service, database, bucket, or paid resource has been created by this code change.

## Object bucket CORS

For direct browser uploads, configure bucket CORS to allow the website origins in `WEB_ORIGINS`, method `PUT`, and header `Content-Type`. Do not make the bucket public. The API issues time-limited signed upload/download URLs.

## Limits and safety

- Video: MP4/MOV, max 100 MB; Kling requires 3–30 seconds.
- The selected face's approximate normalized position and sample timestamp are included in the prompt. Kling Motion Control does not expose a hard subject-ID selector, so multi-person videos are not guaranteed to replace only the selected person; isolate/crop the target person before upload for the most reliable result.
- Reference image: JPG/PNG for Kling, max 10 MB.
- Uploads are checked against declared content type and media signatures before job creation.
- Result downloads are limited to 300 MB and restricted to known provider HTTPS host suffixes.
- The UI requires an explicit likeness/media authorization confirmation.
- Provider calls may incur charges. Mocked tests do not make provider calls or verify account billing access.
