import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { callScript } from './api.js';
import { audioChunks, extractAudio, extractFrames } from './media.js';

const STEPS = [
  ['check', 'Checking access code'],
  ['frames', 'Capturing screenshots from the video'],
  ['audio', 'Extracting audio'],
  ['transcribe', 'Transcribing the talk track'],
  ['analyze', 'Reviewing screenshots with AI'],
  ['score', 'Scoring against the rubric'],
];

function ScoreRows({ items }) {
  return (
    <ul className="plain-list">
      {items.map(i => (
        <li key={i.id || i.label}>
          <span>{i.label}{i.evidence && <em className="evidence"> · {i.evidence}</em>}</span>
          <strong>{i.points}/{i.max}</strong>
        </li>
      ))}
    </ul>
  );
}

function ResultCard({ submission }) {
  const score = submission?.score;
  if (!score) return null;
  const sections = score.sections || [];
  const extra = score.extraCreditItems || [];

  return (
    <section className="card result-card">
      <div className="result-header">
        <div>
          <p className="eyebrow">Automated Capstone Result</p>
          <h2>{score.result}</h2>
        </div>
        <div className="score-pill">
          <strong>{score.requiredScore ?? '-'}</strong><span>/{score.requiredMax ?? 100}</span>
        </div>
      </div>

      {score.assessmentSummary && <p className="summary">{score.assessmentSummary}</p>}
      <div className="score-grid">
        <div><span>Extra Credit</span><strong>+{score.extraCredit ?? 0}/{score.extraMax ?? 15}</strong></div>
        <div><span>Final Score</span><strong>{score.finalScore ?? '-'}/{score.finalMax ?? 115}</strong></div>
      </div>

      <div className="columns">
        {sections.map(sec => (
          <div key={sec.name}>
            <h3>{sec.name} <small>{sec.earned}/{sec.max}</small></h3>
            <ScoreRows items={sec.items} />
          </div>
        ))}
        {extra.length > 0 && (
          <div>
            <h3>Extra Credit</h3>
            <ScoreRows items={extra} />
          </div>
        )}
      </div>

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

      {score.finalRecommendation && (<><h3>Recommendation</h3><p>{score.finalRecommendation}</p></>)}
      {score.screenshotSummaryForSubmission && (
        <>
          <h3>Screenshot Summary for Submission</h3>
          <pre className="summary-box">{score.screenshotSummaryForSubmission}</pre>
        </>
      )}
    </section>
  );
}

function App() {
  const [form, setForm] = useState({ learner_name: '', learner_email: '', partner_team: '', recording_link: '', access_code: '' });
  const [video, setVideo] = useState(null);
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState('');
  const [detail, setDetail] = useState('');
  const [error, setError] = useState('');
  const [submission, setSubmission] = useState(null);
  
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

      setStep('transcribe');
      const chunks = audioChunks(audio);
      let done = 0;
      setDetail(`0 / ${chunks.length}`);
      const texts = await Promise.all(chunks.map(async (chunk) => {
        const { text } = await callScript('transcribe', { accessCode: base.accessCode, audio: chunk });
        done += 1;
        setDetail(`${done} / ${chunks.length}`);
        return text;
      }));
      const transcript = texts.filter(Boolean).join(' ');
      if (!transcript.trim()) throw new Error('No speech was found in the recording. Check that the video has audio.');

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
          Upload your recorded demo. Your browser captures screenshots and the audio,
          then AI transcribes your talk track and scores it against the capstone rubric. The video itself is never uploaded or stored.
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
            Use Chrome or Edge on a laptop or desktop. Scoring usually takes a few minutes; keep this tab open until it finishes.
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
