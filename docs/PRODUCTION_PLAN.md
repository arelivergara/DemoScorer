# Production Plan

## Recommended production architecture

```text
Frontend React app
  -> Authenticated upload session
  -> Direct-to-object-storage upload
  -> Backend creates submission record
  -> Queue worker pulls video from storage
  -> FFmpeg extracts audio chunks + frame samples
  -> OpenAI transcription and vision/scoring calls
  -> Result saved to database
  -> Learner/admin views score report
```

## Why not GitHub Pages only?

A static website cannot securely store API keys, process large video files, run FFmpeg, maintain queues, or keep score records. GitHub Pages can host a frontend, but this workflow needs a backend and worker.

## Suggested stack for production

- Frontend: React, Next.js, or Vite
- Backend: FastAPI or Node/Express
- Worker: Celery/RQ, BullMQ, Cloud Tasks, or a job queue from your hosting provider
- Storage: S3, GCS, Azure Blob, or internal object storage
- Database: Postgres
- Deployment: Render, Fly.io, Railway, AWS ECS/Fargate, GCP Cloud Run, Azure Container Apps, or internal Kubernetes

## Anti-gaming design

The app scores both:

1. What the learner says in the transcript.
2. What the sampled video frames visually suggest.

A learner gets strongest credit when both the talk track and visual evidence align.

## Recommended learner recording instructions

- Record the full screen or browser tab.
- Use 1080p if possible.
- Zoom the browser/UI to 110-125%.
- Say each required moment clearly: “Now I am showing AI Transcripts.”
- Keep the demo under 10 minutes.
- Do not use heavy split-screen layouts.
