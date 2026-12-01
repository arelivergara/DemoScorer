---
title: Capstone Video Scorer
sdk: docker
app_port: 8000
pinned: false
---

# Dialpad SMB Capstone Video Scorer

Learners upload a recorded demo; the app scores it against the Dialpad SMB capstone rubric.

Pipeline (all server-side):

1. FFmpeg extracts audio chunks and samples a screen frame every 30s.
2. The audio is transcribed on the server with open-source Whisper (`faster-whisper`, no external API).
3. Claude (`claude-opus-5-5`) reviews the frames for visual evidence of each demo moment.
4. Claude scores transcript + frame evidence against the rubric and returns a report.

## Architecture

One Docker image (`Dockerfile`): the React UI (`frontend/`) is built and served by the FastAPI app (`backend/main.py`). Scores go to a Google Sheet; nothing is kept long-term on the server.

## Score tracking (Google Sheet)

Videos, audio and frames are deleted as soon as a submission is scored (or fails). Each result is appended as a row to a Google Sheet:

1. Open the tracking sheet > Extensions > Apps Script, paste `google-sheet/Code.gs`, save.
2. Project Settings > Script properties: add `SHEET_SECRET` with a long random value.
3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the web app URL.
4. On the server set `SHEET_WEBHOOK_URL` to that URL and `SHEET_WEBHOOK_SECRET` to the same secret.

## Deploy to Hugging Face Spaces (free)

1. Create a Space: SDK = Docker, hardware = CPU basic (free).
2. Upload this folder's files (not `data/`, `.env`, or `node_modules/`).
3. Space Settings > Variables and secrets: add secrets `ANTHROPIC_API_KEY`, `SHEET_WEBHOOK_URL`, `SHEET_WEBHOOK_SECRET`, and `ACCESS_CODE`.
4. The Space builds and serves the app at its `*.hf.space` URL.

## Run locally (optional)

```bash
cp .env.example .env   # set ANTHROPIC_API_KEY
docker compose up --build
```

Then open http://localhost:8000.

## Environment variables

```text
ANTHROPIC_API_KEY=required
ACCESS_CODE=optional; when set, uploads require it
ADMIN_TOKEN=optional; required (X-Admin-Token header) to list all submissions
VISION_MODEL / SCORING_MODEL=default claude-opus-5-5
WHISPER_MODEL=default base.en (small.en is more accurate, slower)
FRAME_EVERY_SECONDS=default 30
MAX_FRAMES_TO_ANALYZE=default 16
AUDIO_SEGMENT_SECONDS=default 900
SHEET_WEBHOOK_URL / SHEET_WEBHOOK_SECRET=Google Sheet tracking (see above)
APP_DATA_DIR=temporary working folder, default /tmp/capstone in Docker
```

## Submission workflow

Learner uploads:

- Name
- Email
- Partner/team
- Optional recording link for reference
- Actual video/audio file

The backend returns a submission ID and starts processing. The frontend polls until the result is complete.

## Scoring model

Required score: 100 points

### A. Talk Track and Demo Flow - 50 points

- Opening and SMB context: 10
- Phone call/contact center talk track: 6
- AI Transcripts explanation: 8
- AI Live Coach Cards explanation: 8
- Analytics explanation: 6
- Live monitoring explanation: 6
- Whisper/barge/takeover explanation: 6

### B. Visual Evidence - 40 points

- Contact center call evidence: 7
- AI Transcript evidence: 7
- AI Live Coach Card evidence: 7
- Analytics evidence: 6
- Live monitoring evidence: 7
- Whisper/barge/takeover evidence: 6

### C. Submission Completeness - 10 points

- Processed transcript available: 5
- Visual frame analysis available: 5

Extra credit: up to 15 points

- Live CSAT/sentiment: 3
- AI Scorecards: 3
- AI Playbooks: 3
- Custom Moments: 3
- Personalized talk track: 3

## Important limitations

This app is much stronger than a Custom GPT for video ingestion, but automated screen judging is still probabilistic. The frame analysis samples screenshots and asks a vision model to classify evidence. It can miss features if the video is blurry, too small, or moves too quickly.

For best results:

- Ask learners to record at 1080p.
- Ask them to zoom browser/UI to 110-125%.
- Ask them to clearly say each demo moment out loud.
- Keep demos near 10 minutes.
- Avoid tiny split-screen recordings.

## Production hardening checklist

Before using this with hundreds of external learners, add:

- Authentication / SSO
- Signed uploads to cloud storage, such as S3 or GCS
- Queue worker, such as Celery, RQ, Cloud Tasks, or BullMQ
- Admin dashboard
- CSV export
- Retention policy / deletion workflow
- PII notice and consent language
- Rate limits and file size limits
- Malware scanning for uploads
- Better logging and observability

