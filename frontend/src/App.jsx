import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const API_BASE = import.meta.env.VITE_API_BASE || '';
const POLL_STATUSES = new Set(['queued', 'processing_audio', 'transcribing', 'extracting_frames', 'analyzing_frames', 'scoring']);

function statusLabel(status) {
  const labels = {
    queued: 'Queued',
    processing_audio: 'Processing audio',
    transcribing: 'Transcribing demo',
    extracting_frames: 'Extracting video frames',
    analyzing_frames: 'Analyzing screen evidence',
    scoring: 'Scoring capstone',
    complete: 'Complete',
    failed: 'Failed',
  };
  return labels[status] || status || 'Not submitted';
}

function ResultCard({ submission }) {
  const score = submission?.score;
  if (!score) return null;
  const checklist = score.requiredDemoChecklist || {};
  const breakdown = score.scoreBreakdown || {};
  const visual = score.visualEvidenceBreakdown || {};
  const extra = score.extraCreditBreakdown || {};

  return (
    <section className="card result-card">
      <div className="result-header">
        <div>
          <p className="eyebrow">Automated Capstone Result</p>
          <h2>{score.result}</h2>
        </div>
        <div className="score-pill">
          <strong>{score.requiredScore ?? '-'}</strong><span>/100</span>
        </div>
      </div>

      <p className="summary">{score.assessmentSummary}</p>
      <div className="score-grid">
        <div><span>Extra Credit</span><strong>+{score.extraCredit ?? 0}/15</strong></div>
        <div><span>Final Score</span><strong>{score.finalScore ?? '-'}/115</strong></div>
      </div>

      <h3>Required Demo Checklist</h3>
      <div className="checklist">
        {Object.entries(checklist).map(([key, value]) => (
          <div key={key} className="check-row"><span>{prettify(key)}</span><strong>{value}</strong></div>
        ))}
      </div>

      <div className="columns">
        <div>
          <h3>Talk Track Breakdown</h3>
          <ul className="plain-list">
            {Object.entries(breakdown).map(([key, value]) => <li key={key}><span>{prettify(key)}</span><strong>{value}</strong></li>)}
          </ul>
        </div>
        <div>
          <h3>Visual Evidence</h3>
          <ul className="plain-list">
            {Object.entries(visual).map(([key, value]) => <li key={key}><span>{prettify(key)}</span><strong>{value}</strong></li>)}
          </ul>
        </div>
      </div>

      <h3>Extra Credit</h3>
      <ul className="plain-list compact">
        {Object.entries(extra).map(([key, value]) => <li key={key}><span>{prettify(key)}</span><strong>{value}</strong></li>)}
      </ul>

      <div className="columns">
        <div>
          <h3>What Went Well</h3>
          <ol>{(score.whatWentWell || []).map((item, idx) => <li key={idx}>{item}</li>)}</ol>
        </div>
        <div>
          <h3>Required Improvements</h3>
          <ol>{(score.requiredImprovements || []).map((item, idx) => <li key={idx}>{item}</li>)}</ol>
        </div>
      </div>

      <h3>Screenshot Summary for Submission</h3>
      <pre className="summary-box">{score.screenshotSummaryForSubmission}</pre>
    </section>
  );
}

function prettify(key) {
  return key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
}

function App() {
  const [form, setForm] = useState({ learner_name: '', learner_email: '', partner_team: '', recording_link: '', access_code: '' });
  const [video, setVideo] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submissionId, setSubmissionId] = useState(localStorage.getItem('lastSubmissionId') || '');
  const [submission, setSubmission] = useState(null);
  const [error, setError] = useState('');

  const canSubmit = useMemo(() => form.learner_name && form.learner_email && video && !submitting, [form, video, submitting]);

  useEffect(() => {
    if (!submissionId) return;
    let cancelled = false;
    async function poll() {
      try {
        const res = await fetch(`${API_BASE}/api/submissions/${submissionId}`);
        if (!res.ok) throw new Error(`Status ${res.status}`);
        const data = await res.json();
        if (!cancelled) setSubmission(data);
        if (!cancelled && POLL_STATUSES.has(data.status)) {
          setTimeout(poll, 5000);
        }
      } catch (err) {
        if (!cancelled) setError(`Could not fetch submission: ${err.message}`);
      }
    }
    poll();
    return () => { cancelled = true; };
  }, [submissionId]);

  function updateField(e) {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const body = new FormData();
      Object.entries(form).forEach(([key, value]) => body.append(key, value));
      body.append('video', video);
      const res = await fetch(`${API_BASE}/api/submissions`, { method: 'POST', body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Submission failed');
      localStorage.setItem('lastSubmissionId', data.submissionId);
      setSubmissionId(data.submissionId);
      setSubmission(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main>
      <section className="hero">
        <p className="eyebrow">Dialpad SMB Enablement</p>
        <h1>Capstone Video Scorer</h1>
        <p>
          Upload a recorded demo. The app extracts audio, transcribes the talk track, samples screen frames,
          and scores the submission against the Dialpad SMB capstone rubric.
        </p>
      </section>

      <section className="card">
        <h2>Submit demo recording</h2>
        <form onSubmit={submit}>
          <div className="grid">
            <label>Learner name<input name="learner_name" value={form.learner_name} onChange={updateField} required /></label>
            <label>Learner email<input type="email" name="learner_email" value={form.learner_email} onChange={updateField} required /></label>
            <label>Partner / team<input name="partner_team" value={form.partner_team} onChange={updateField} /></label>
            <label>Recording link, optional<input name="recording_link" value={form.recording_link} onChange={updateField} placeholder="For audit/reference only" /></label>
            <label>Access code<input name="access_code" value={form.access_code} onChange={updateField} placeholder="If your facilitator gave you one" /></label>
          </div>
          <label className="file-label">
            Demo video file
            <input type="file" accept="video/*,audio/*,.mp4,.mov,.m4v,.webm,.mkv,.mp3,.m4a,.wav" onChange={e => setVideo(e.target.files?.[0] || null)} required />
          </label>
          <p className="note">
            Large video files are accepted by this app, then converted server-side into compressed audio chunks and sampled frames.
          </p>
          <button disabled={!canSubmit}>{submitting ? 'Submitting...' : 'Upload and score'}</button>
        </form>
        {error && <p className="error">{error}</p>}
      </section>

      {submissionId && (
        <section className="card status-card">
          <div>
            <p className="eyebrow">Submission ID</p>
            <code>{submissionId}</code>
          </div>
          <div>
            <p className="eyebrow">Status</p>
            <strong>{statusLabel(submission?.status)}</strong>
          </div>
          {submission?.error && <p className="error">{submission.error}</p>}
        </section>
      )}

      <ResultCard submission={submission} />
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
