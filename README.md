# Dialpad SMB Capstone Video Scorer

A website (hosted free on GitHub Pages) where learners upload a recorded demo and get it scored against the Dialpad SMB capstone rubric. Every result is logged to a Google Sheet.


> **Want your own copy?** Follow **[MANAGER_SETUP.md](MANAGER_SETUP.md)**. You'll get your own site, API key, and results sheet in about 20 minutes, with no coding.

## How it works

1. **In the learner's browser:** screenshots are taken from the video (up to 16) and the audio is extracted and split into 4-minute WAV chunks. The video file itself is never uploaded.
2. **Google Apps Script** (attached to the score sheet) sends the audio to OpenAI for transcription (`gpt-4o-transcribe`), then sends the screenshots and transcript to OpenAI (`gpt-5.6-terra` by default) with the API key it keeps secret, and appends the result to the sheet.
3. The score report is shown to the learner to screenshot.

```
frontend/                 the website (React + Vite), built and published by GitHub Actions
google-sheet/Code.gs      the Apps Script: access code check, OpenAI calls, sheet logging
.github/workflows/pages.yml  builds and deploys the site on every push to main
```

## Setup

### 1. Google Sheet + Apps Script

1. Open the score sheet > **Extensions > Apps Script**. Replace the editor contents with `google-sheet/Code.gs` and save.
2. **Project Settings > Script properties**, add:
   - `OPENAI_API_KEY` – your OpenAI API key
   - `ACCESS_CODE` – the code learners must type on the site
   - `OPENAI_MODEL` – optional, defaults to `gpt-5.6-terra`
   - `OPENAI_TRANSCRIBE_MODEL` – optional, defaults to `gpt-4o-transcribe`
3. **Deploy > New deployment > Web app**. Execute as: **Me**. Who has access: **Anyone**. Authorize, then copy the **Web app URL** (ends in `/exec`).

After editing the script later, use **Deploy > Manage deployments > Edit > New version** so the same URL picks up the change.

### 2. GitHub Pages

1. Create a GitHub repository and push this folder to it (`data/` and `.env` are git-ignored).
2. Repo **Settings > Secrets and variables > Actions > Variables**: add `SCRIPT_URL` = the Web app URL.
3. Repo **Settings > Pages > Source: GitHub Actions**.
4. Push to `main` (or run the workflow from the Actions tab). The site appears at `https://<owner>.github.io/<repo>/`.

### Local development

```bash
cd frontend
npm install
VITE_SCRIPT_URL=https://script.google.com/macros/s/.../exec npm run dev
```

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

- Use Chrome or Edge on a laptop/desktop; keep the tab open until scoring finishes.

- Ask learners to record at 1080p.
- Ask them to zoom browser/UI to 110-125%.
- Ask them to clearly say each demo moment out loud.
- Keep demos near 10 minutes.
- Avoid tiny split-screen recordings.

## Notes

- Anyone with the site link can open it; only people with the access code can score. The access code is checked by the Apps Script, not the page.
- Each Apps Script call to OpenAI must finish within about 60 seconds, so scoring uses `reasoning_effort: low`. If scores time out, reduce screenshots or switch `OPENAI_MODEL`.
- Apps Script quotas (per Google account) limit daily executions and URL fetches; check them if many learners submit at once.
