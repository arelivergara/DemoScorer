import base64
import json
import os
import shutil
import sqlite3
import subprocess
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import BackgroundTasks, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi import Header
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
import anthropic

BASE_DIR = Path(os.getenv("APP_DATA_DIR", "./data")).resolve()
UPLOAD_DIR = BASE_DIR / "uploads"
DB_PATH = BASE_DIR / "capstone.db"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

# Transcription runs locally on the server with faster-whisper (Claude does not accept audio).
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "base.en")
VISION_MODEL = os.getenv("VISION_MODEL", "claude-opus-5-5")
SCORING_MODEL = os.getenv("SCORING_MODEL", "claude-opus-5-5")
ACCESS_CODE = os.getenv("ACCESS_CODE", "")  # optional: required on uploads when set
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "")  # required to list all submissions
STATIC_DIR = Path(os.getenv("STATIC_DIR", "./static")).resolve()
# Google Sheet tracking: URL of the Apps Script web app bound to the sheet, plus a shared secret.
SHEET_WEBHOOK_URL = os.getenv("SHEET_WEBHOOK_URL", "")
SHEET_WEBHOOK_SECRET = os.getenv("SHEET_WEBHOOK_SECRET", "")

_claude: Optional[anthropic.Anthropic] = None


def claude() -> anthropic.Anthropic:
    global _claude
    if _claude is None:
        _claude = anthropic.Anthropic()
    return _claude


def claude_json(model: str, content: Any, schema: Dict[str, Any], system: Optional[str] = None) -> Dict[str, Any]:
    """Call Claude with a JSON-schema-constrained output and return the parsed object."""
    kwargs: Dict[str, Any] = dict(
        model=model,
        max_tokens=16000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        output_config={"effort": "medium", "format": {"type": "json_schema", "schema": schema}},
        messages=[{"role": "user", "content": content}],
    )
    if system:
        kwargs["system"] = system
    response = claude().beta.messages.create(**kwargs)
    if response.stop_reason == "refusal":
        raise RuntimeError("Claude declined to process this request.")
    if response.stop_reason == "max_tokens":
        raise RuntimeError("Claude response was cut off (max_tokens).")
    text = next(b.text for b in response.content if b.type == "text")
    return json.loads(text)
AUDIO_SEGMENT_SECONDS = int(os.getenv("AUDIO_SEGMENT_SECONDS", "900"))
FRAME_EVERY_SECONDS = int(os.getenv("FRAME_EVERY_SECONDS", "30"))
MAX_FRAMES_TO_ANALYZE = int(os.getenv("MAX_FRAMES_TO_ANALYZE", "16"))

app = FastAPI(title="Dialpad SMB Capstone Video Scorer", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ALLOW_ORIGINS", "*").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS submissions (
                id TEXT PRIMARY KEY,
                learner_name TEXT NOT NULL,
                learner_email TEXT NOT NULL,
                partner_team TEXT,
                recording_link TEXT,
                video_filename TEXT,
                status TEXT NOT NULL,
                error TEXT,
                transcript TEXT,
                frame_analysis_json TEXT,
                score_json TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


init_db()


def update_submission(submission_id: str, **fields: Any) -> None:
    if not fields:
        return
    fields["updated_at"] = now_iso()
    keys = list(fields.keys())
    sql = f"UPDATE submissions SET {', '.join([k + ' = ?' for k in keys])} WHERE id = ?"
    values = [fields[k] for k in keys] + [submission_id]
    with db() as conn:
        conn.execute(sql, values)
        conn.commit()


def run_cmd(cmd: List[str], cwd: Optional[Path] = None) -> None:
    result = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"Command failed: {' '.join(cmd)}\nSTDERR:\n{result.stderr[-4000:]}")


def extract_audio_chunks(video_path: Path, out_dir: Path) -> List[Path]:
    audio_dir = out_dir / "audio_chunks"
    audio_dir.mkdir(parents=True, exist_ok=True)
    pattern = str(audio_dir / "audio_%03d.mp3")
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(video_path),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-b:a",
        "64k",
        "-f",
        "segment",
        "-segment_time",
        str(AUDIO_SEGMENT_SECONDS),
        pattern,
    ]
    run_cmd(cmd)
    chunks = sorted(audio_dir.glob("audio_*.mp3"))
    if not chunks:
        raise RuntimeError("No audio chunks were produced. Check whether the video has an audio track.")
    return chunks


_whisper = None


def whisper_model():
    global _whisper
    if _whisper is None:
        from faster_whisper import WhisperModel

        _whisper = WhisperModel(WHISPER_MODEL, device="cpu", compute_type="int8")
    return _whisper


def transcribe_chunks(chunks: List[Path]) -> str:
    model = whisper_model()
    parts: List[str] = []
    prompt = (
        "This is a Dialpad SMB Contact Center capstone demo. The learner may mention AI Transcripts, "
        "AI Live Coach Cards, Real-Time Assist, Analytics, live monitoring, whisper, barge, takeover, "
        "AI Scorecards, AI Playbooks, Custom Moments, Live CSAT, and SMB customer pain points."
    )
    for idx, chunk in enumerate(chunks, start=1):
        segments, _info = model.transcribe(str(chunk), language="en", initial_prompt=prompt, vad_filter=True)
        text = " ".join(seg.text.strip() for seg in segments)
        parts.append(f"[Audio chunk {idx}]\n{text.strip()}")
    return "\n\n".join(parts).strip()


def extract_frames(video_path: Path, out_dir: Path) -> List[Path]:
    frame_dir = out_dir / "frames"
    frame_dir.mkdir(parents=True, exist_ok=True)
    fps_expr = f"fps=1/{FRAME_EVERY_SECONDS},scale=1280:-1"
    pattern = str(frame_dir / "frame_%04d.jpg")
    cmd = ["ffmpeg", "-y", "-i", str(video_path), "-vf", fps_expr, "-q:v", "4", pattern]
    run_cmd(cmd)
    frames = sorted(frame_dir.glob("frame_*.jpg"))[:MAX_FRAMES_TO_ANALYZE]
    return frames


FRAME_SCHEMA = {
    "type": "object",
    "properties": {
        "evidence": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "category": {"type": "string"},
                    "confidence": {"type": "string", "enum": ["high", "medium", "low"]},
                    "frameFile": {"type": "string"},
                    "description": {"type": "string"},
                },
                "required": ["category", "confidence", "frameFile", "description"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["evidence"],
    "additionalProperties": False,
}


def analyze_frame_batch(frames: List[Path], batch_number: int) -> Dict[str, Any]:
    content: List[Dict[str, Any]] = []
    for frame in frames:
        content.append({"type": "text", "text": f"Frame file: {frame.name}"})
        content.append(
            {
                "type": "image",
                "source": {
                    "type": "base64",
                    "media_type": "image/jpeg",
                    "data": base64.standard_b64encode(frame.read_bytes()).decode("utf-8"),
                },
            }
        )
    content.append(
        {
            "type": "text",
            "text": (
                "These are screenshots sampled from a Dialpad SMB Contact Center demo recording. "
                "For each frame, list any visible evidence of these categories: contact center call UI, "
                "AI Transcripts, AI Live Coach Cards, Analytics, live monitoring/listen, whisper/barge/takeover, "
                "Live CSAT/sentiment, AI Scorecards, AI Playbooks, Custom Moments. Only report what is actually "
                "visible on screen. Use the frame file names given above."
            ),
        }
    )
    parsed = claude_json(VISION_MODEL, content, FRAME_SCHEMA)
    parsed["batchNumber"] = batch_number
    return parsed


def analyze_frames(frames: List[Path]) -> Dict[str, Any]:
    if not frames:
        return {"batches": [], "note": "No frames extracted from video."}
    batches: List[Dict[str, Any]] = []
    batch_size = 4
    for i in range(0, len(frames), batch_size):
        batch_frames = frames[i : i + batch_size]
        batches.append(analyze_frame_batch(batch_frames, batch_number=(i // batch_size) + 1))
    return {"frameSampleSeconds": FRAME_EVERY_SECONDS, "framesAnalyzed": len(frames), "batches": batches}


SCORING_SYSTEM_PROMPT = """Score a Dialpad SMB demo. Required score is 100 points.

A. Talk Track (50 pts): Opening/SMB (10), Phone call (6), AI Transcripts (8), Coach Cards (8), Analytics (6), Monitoring (6), Whisper/barge/takeover (6).
B. Visual Evidence (40 pts): Contact center (7), AI Transcripts (7), Coach Cards (7), Analytics (6), Monitoring (7), Whisper/barge/takeover (6).
C. Completeness (10 pts): Transcript (5), Frame analysis (5).
Extra Credit (up to 15): CSAT (3), Scorecards (3), Playbooks (3), Custom Moments (3), Personalized talk (3).

Evidence: Evidence verified | Mentioned only | Missing | Unable to assess.
Pass: Strong Pass (90+) | Pass (75-89) | Needs Practice (60-74) | Redo (below 60).

Point values in each breakdown must stay within the ranges above, and the totals must add up.""".strip()


def _int_fields(names: List[str]) -> Dict[str, Any]:
    return {
        "type": "object",
        "properties": {n: {"type": "integer"} for n in names},
        "required": names,
        "additionalProperties": False,
    }


EVIDENCE_LABELS = ["Evidence verified", "Mentioned only", "Missing", "Unable to assess"]
CHECKLIST_KEYS = ["contactCenterCall", "aiTranscripts", "aiLiveCoachCards", "analyticsOverview", "liveMonitoringListen", "whisperBargeTakeover"]
SCORE_SCHEMA = {
    "type": "object",
    "properties": {
        "requiredScore": {"type": "integer"},
        "extraCredit": {"type": "integer"},
        "finalScore": {"type": "integer"},
        "result": {"type": "string", "enum": ["Strong Pass", "Pass", "Needs Practice", "Redo Required"]},
        "assessmentSummary": {"type": "string"},
        "scoreBreakdown": _int_fields([
            "openingAndSmbContext", "contactCenterCallTalkTrack", "aiTranscriptsTalkTrack",
            "aiLiveCoachCardsTalkTrack", "analyticsTalkTrack", "liveMonitoringTalkTrack",
            "whisperBargeTakeoverTalkTrack", "visualEvidence", "submissionCompleteness",
        ]),
        "visualEvidenceBreakdown": _int_fields(CHECKLIST_KEYS),
        "requiredDemoChecklist": {
            "type": "object",
            "properties": {k: {"type": "string", "enum": EVIDENCE_LABELS} for k in CHECKLIST_KEYS},
            "required": CHECKLIST_KEYS,
            "additionalProperties": False,
        },
        "extraCreditBreakdown": _int_fields([
            "liveCsatOrSentiment", "aiScorecards", "aiPlaybooks", "customMoments", "personalizedTalkTrack",
        ]),
        "whatWentWell": {"type": "array", "items": {"type": "string"}},
        "requiredImprovements": {"type": "array", "items": {"type": "string"}},
        "finalRecommendation": {"type": "string"},
        "screenshotSummaryForSubmission": {"type": "string"},
    },
    "required": [
        "requiredScore", "extraCredit", "finalScore", "result", "assessmentSummary", "scoreBreakdown",
        "visualEvidenceBreakdown", "requiredDemoChecklist", "extraCreditBreakdown", "whatWentWell",
        "requiredImprovements", "finalRecommendation", "screenshotSummaryForSubmission",
    ],
    "additionalProperties": False,
}


def score_submission(metadata: Dict[str, Any], transcript: str, frame_analysis: Dict[str, Any]) -> Dict[str, Any]:
    user_payload = {
        "metadata": metadata,
        "transcript": transcript,
        "frameAnalysis": frame_analysis,
        "requiredJsonSchema": {
            "requiredScore": "number 0-100",
            "extraCredit": "number 0-15",
            "finalScore": "number 0-115",
            "result": "Strong Pass | Pass | Needs Practice | Redo Required",
            "scoreBreakdown": {
                "openingAndSmbContext": "0-10",
                "contactCenterCallTalkTrack": "0-6",
                "aiTranscriptsTalkTrack": "0-8",
                "aiLiveCoachCardsTalkTrack": "0-8",
                "analyticsTalkTrack": "0-6",
                "liveMonitoringTalkTrack": "0-6",
                "whisperBargeTakeoverTalkTrack": "0-6",
                "visualEvidence": "0-40",
                "submissionCompleteness": "0-10",
            },
            "visualEvidenceBreakdown": {
                "contactCenterCall": "0-7",
                "aiTranscripts": "0-7",
                "aiLiveCoachCards": "0-7",
                "analyticsOverview": "0-6",
                "liveMonitoringListen": "0-7",
                "whisperBargeTakeover": "0-6",
            },
            "requiredDemoChecklist": {
                "contactCenterCall": "evidence label",
                "aiTranscripts": "evidence label",
                "aiLiveCoachCards": "evidence label",
                "analyticsOverview": "evidence label",
                "liveMonitoringListen": "evidence label",
                "whisperBargeTakeover": "evidence label",
            },
            "extraCreditBreakdown": {
                "liveCsatOrSentiment": "0-3",
                "aiScorecards": "0-3",
                "aiPlaybooks": "0-3",
                "customMoments": "0-3",
                "personalizedTalkTrack": "0-3",
            },
            "whatWentWell": ["string", "string"],
            "requiredImprovements": ["string", "string"],
            "finalRecommendation": "string",
            "screenshotSummaryForSubmission": "string",
        },
    }
    return claude_json(
        SCORING_MODEL,
        json.dumps(user_payload, ensure_ascii=False),
        SCORE_SCHEMA,
        system=SCORING_SYSTEM_PROMPT,
    )


def send_to_sheet(row: Dict[str, Any], score: Optional[Dict[str, Any]], error: Optional[str]) -> Optional[str]:
    """Append one result row to the Google Sheet. Returns an error string, or None on success/skip."""
    if not SHEET_WEBHOOK_URL:
        return None
    payload = {
        "secret": SHEET_WEBHOOK_SECRET,
        "submissionId": row["id"],
        "submittedAt": row["created_at"],
        "scoredAt": now_iso(),
        "learnerName": row["learner_name"],
        "learnerEmail": row["learner_email"],
        "partnerTeam": row["partner_team"],
        "recordingLink": row["recording_link"],
        "videoFilename": row["video_filename"],
        "status": "failed" if error else "complete",
        "error": error or "",
        "score": score or {},
    }
    req = urllib.request.Request(
        SHEET_WEBHOOK_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            body = resp.read().decode("utf-8", "replace")
        if '"ok":true' not in body.replace(" ", ""):
            return f"Sheet rejected the row: {body[:300]}"
    except Exception as exc:  # noqa: BLE001
        return f"Could not write to Google Sheet: {exc}"
    return None


def get_row(submission_id: str) -> sqlite3.Row:
    with db() as conn:
        return conn.execute("SELECT * FROM submissions WHERE id = ?", (submission_id,)).fetchone()


def process_video_submission(submission_id: str, video_path: Path) -> None:
    work_dir = video_path.parent
    score: Optional[Dict[str, Any]] = None
    error: Optional[str] = None
    try:
        update_submission(submission_id, status="processing_audio")
        audio_chunks = extract_audio_chunks(video_path, work_dir)

        update_submission(submission_id, status="transcribing")
        transcript = transcribe_chunks(audio_chunks)
        update_submission(submission_id, transcript=transcript)

        update_submission(submission_id, status="extracting_frames")
        frames = extract_frames(video_path, work_dir)

        update_submission(submission_id, status="analyzing_frames")
        frame_analysis = analyze_frames(frames)
        update_submission(submission_id, frame_analysis_json=json.dumps(frame_analysis))

        row = get_row(submission_id)
        metadata = {
            "submissionId": submission_id,
            "learnerName": row["learner_name"],
            "partnerTeam": row["partner_team"],
            "videoFilename": row["video_filename"],
        }

        update_submission(submission_id, status="scoring")
        score = score_submission(metadata, transcript, frame_analysis)
        update_submission(submission_id, status="complete", score_json=json.dumps(score))
    except Exception as exc:  # noqa: BLE001
        error = str(exc)
        update_submission(submission_id, status="failed", error=error)
    finally:
        # Videos, audio and frames are only needed while scoring: delete them.
        shutil.rmtree(work_dir, ignore_errors=True)

    sheet_error = send_to_sheet(get_row(submission_id), score, error)
    if sheet_error:
        update_submission(submission_id, error=((error + " | ") if error else "") + sheet_error)


@app.get("/api/health")
def health() -> Dict[str, str]:
    return {"status": "ok", "time": now_iso()}


@app.post("/api/submissions")
async def create_submission(
    background_tasks: BackgroundTasks,
    learner_name: str = Form(...),
    learner_email: str = Form(...),
    partner_team: str = Form(""),
    recording_link: str = Form(""),
    access_code: str = Form(""),
    video: UploadFile = File(...),
) -> Dict[str, str]:
    if ACCESS_CODE and access_code != ACCESS_CODE:
        raise HTTPException(status_code=403, detail="Invalid access code.")
    submission_id = str(uuid.uuid4())
    safe_name = Path(video.filename or "upload.mp4").name
    sub_dir = UPLOAD_DIR / submission_id
    sub_dir.mkdir(parents=True, exist_ok=True)
    video_path = sub_dir / safe_name

    with video_path.open("wb") as buffer:
        shutil.copyfileobj(video.file, buffer)

    with db() as conn:
        conn.execute(
            """
            INSERT INTO submissions (
                id, learner_name, learner_email, partner_team, recording_link,
                video_filename, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                submission_id,
                learner_name,
                learner_email,
                partner_team,
                recording_link,
                safe_name,
                "queued",
                now_iso(),
                now_iso(),
            ),
        )
        conn.commit()

    background_tasks.add_task(process_video_submission, submission_id, video_path)
    return {"submissionId": submission_id, "status": "queued"}


@app.get("/api/submissions/{submission_id}")
def get_submission(submission_id: str) -> JSONResponse:
    with db() as conn:
        row = conn.execute("SELECT * FROM submissions WHERE id = ?", (submission_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Submission not found")

    payload = dict(row)
    for key in ["frame_analysis_json", "score_json"]:
        if payload.get(key):
            try:
                payload[key.replace("_json", "")] = json.loads(payload[key])
            except json.JSONDecodeError:
                payload[key.replace("_json", "")] = payload[key]
        payload.pop(key, None)
    return JSONResponse(payload)


@app.get("/api/submissions")
def list_submissions(x_admin_token: str = Header("")) -> List[Dict[str, Any]]:
    if not ADMIN_TOKEN or x_admin_token != ADMIN_TOKEN:
        raise HTTPException(status_code=403, detail="Admin token required.")
    with db() as conn:
        rows = conn.execute(
            "SELECT id, learner_name, learner_email, partner_team, status, created_at, updated_at, error FROM submissions ORDER BY created_at DESC"
        ).fetchall()
    return [dict(row) for row in rows]


# Serve the built React frontend from the same service (single deployable app).
if STATIC_DIR.exists():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{full_path:path}")
    def spa(full_path: str) -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")
