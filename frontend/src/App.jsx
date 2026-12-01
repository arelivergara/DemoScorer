import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { callScript } from './api.js';
import { extractAudio, extractFrames } from './media.js';

const STEPS = [
  ['check', 'Checking access code'],
  ['frames', 'Capturing screenshots from the video'],
  ['audio', 'Extracting audio'],
  ['model', 'Loading speech-to-text model (first time only)'],
  ['transcribe', 'Transcribing the talk track'],
  ['analyze', 'Reviewing screenshots with Claude'],
  ['score', 'Scoring against the rubric'],
];

function transcribe(audio, onUpdate) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./whisper.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.type === 'done') { worker.terminate(); resolve(data.text); }
      else if (data.type === 'error') { worker.terminate(); reject(new Error(`Transcription failed: ${data.message}`)); }
      else onUpdate(data);
    };
    worker.onerror = (e) => { worker.terminate(); reject(new Error(`Transcription failed: ${e.message}`)); };
    worker.postMessage({ audio }, [audio.buffer]);
  });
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
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState('');
  const [detail, setDetail] = useState('');
  const [error, setError] = useState('');
  const [submission, setSubmission] = useState(null);
  const downloads = useRef({});

  const canSubmit = useMemo(
    () => form.learner_name && form.learner_email && form.access_code && video && !running,
    [form, video, running],
  );

  useEffect(() => {
    if (!running) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  function updateField(e) {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setSubmission(null);
    setRunning(true);
    downloads.current = {};
    const base = {
      accessCode: form.access_code.trim(),
      submissionId: crypto.randomUUID(),
      submittedAt: new Date().toISOString(),
      learnerName: form.learner_name.trim(),
      learnerEmail: form.learner_email.trim(),
      partnerTeam: form.partner_team.trim(),
      recordingLink: form.recording_link.trim(),
      videoFilename: video.name,
    };
    let codeOk = false;
    try {
      setStep('check'); setDetail('');
      await callScript('checkCode', { accessCode: base.accessCode });
      codeOk = true;

      setStep('frames');
      const { frames } = await extractFrames(video, (f) => setDetail(`${Math.round(f * 100)}%`));

      setStep('audio'); setDetail('');
      const audio = await extractAudio(video);

      setStep('model');
      const transcript = await transcribe(audio, (msg) => {
        if (msg.type === 'download') {
          downloads.current[msg.file] = msg;
          const all = Object.values(downloads.current);
          const loaded = all.reduce((a, d) => a + d.loaded, 0), total = all.reduce((a, d) => a + d.total, 0);
          setDetail(`${Math.round(loaded / 1e6)} / ${Math.round(total / 1e6)} MB`);
        } else if (msg.type === 'ready') {
          setStep('transcribe'); setDetail('');
        } else if (msg.type === 'progress') {
          setStep('transcribe'); setDetail(`${Math.round((msg.done / msg.total) * 100)}%`);
        }
      });

      setStep('analyze'); setDetail('');
      const batches = [];
      for (let i = 0; i < frames.length; i += 4) batches.push(frames.slice(i, i + 4));
      const results = await Promise.all(batches.map(b => callScript('analyzeFrames', { accessCode: base.accessCode, frames: b })));
      const frameAnalysis = {
        framesAnalyzed: frames.length,
        evidence: results.flatMap(r => r.result?.evidence || []),
      };

      setStep('score');
      const { score } = await callScript('score', { ...base, transcript, frameAnalysis });
      setSubmission({ score });
      setStep('done');
    } catch (err) {
      setError(err.message || String(err));
      setStep('');
      if (codeOk) callScript('logFailure', { ...base, error: err.message || String(err) }).catch(() => {});
    } finally {
      setRunning(false);
      setDetail('');
    }
  }

  const activeIndex = STEPS.findIndex(([key]) => key === step);

  return (
    <main>
      <section className="hero">
        <p className="eyebrow">Dialpad SMB Enablement</p>
        <h1>Capstone Video Scorer</h1>
        <p>
          Upload your recorded demo. Your browser captures screenshots and transcribes the talk track,
          then Claude scores it against the Dialpad SMB capstone rubric. Your video is never uploaded or stored.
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
            <label>Access code<input name="access_code" value={form.access_code} onChange={updateField} placeholder="From your facilitator" required /></label>
          </div>
          <label className="file-label">
            Demo video file
            <input type="file" accept="video/*,.mp4,.mov,.m4v,.webm" onChange={e => setVideo(e.target.files?.[0] || null)} required />
          </label>
          <p className="note">
            Use Chrome or Edge on a laptop or desktop. Scoring takes about 5–15 minutes for a 10-minute demo; keep this tab open until it finishes.
          </p>
          <button disabled={!canSubmit}>{running ? 'Scoring...' : 'Score my demo'}</button>
        </form>
        {error && <p className="error">{error}</p>}
      </section>

      {(running || step === 'done') && (
        <section className="card">
          <h2>{step === 'done' ? 'Done' : 'Working on it'}</h2>
          <ol className="steps">
            {STEPS.map(([key, label], i) => {
              const state = step === 'done' || i < activeIndex ? 'done' : i === activeIndex ? 'active' : 'todo';
              return (
                <li key={key} className={`step ${state}`}>
                  <span>{label}</span>
                  {state === 'active' && detail && <strong>{detail}</strong>}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <ResultCard submission={submission} />
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
