/**
 * Capstone Video Scorer – server side (Google Apps Script, bound to the score sheet).
 *
 * The GitHub Pages site sends screenshots + a transcript here. This script keeps the OpenAI
 * API key secret, asks the model to review and score the demo, appends a row to the sheet, and
 * returns the score to the browser.
 *
 * Setup: Project Settings > Script properties:
 *   OPENAI_API_KEY     (required)
 *   ACCESS_CODE        (required – learners type this on the site)
 *   OPENAI_MODEL       (optional, default gpt-5.6-terra)
 *   OPENAI_TRANSCRIBE_MODEL (optional, default gpt-4o-transcribe)
 * Then Deploy > New deployment > Web app, Execute as: Me, Who has access: Anyone.
 */

var DEFAULT_MODEL = 'gpt-5.6-terra';
var DEFAULT_TRANSCRIBE_MODEL = 'gpt-4o-transcribe';
var TRANSCRIBE_PROMPT =
  'This is a Dialpad SMB Contact Center capstone demo. The learner may mention AI Transcripts, ' +
  'AI Live Coach Cards, Real-Time Assist, Analytics, live monitoring, whisper, barge, takeover, ' +
  'AI Scorecards, AI Playbooks, Custom Moments, Live CSAT, and SMB customer pain points.';

var HEADERS = [
  'Scored at', 'Submitted at', 'Submission ID', 'Learner name', 'Learner email', 'Partner / team',
  'Recording link', 'Video file', 'Status', 'Error',
  'Result', 'Required score (/100)', 'Extra credit (/15)', 'Final score (/115)',
  'Opening & SMB context (/10)', 'Contact center talk track (/6)', 'AI Transcripts talk track (/8)',
  'AI Live Coach Cards talk track (/8)', 'Analytics talk track (/6)', 'Live monitoring talk track (/6)',
  'Whisper/barge/takeover talk track (/6)', 'Visual evidence (/40)', 'Submission completeness (/10)',
  'Visual: contact center call (/7)', 'Visual: AI Transcripts (/7)', 'Visual: AI Live Coach Cards (/7)',
  'Visual: analytics (/6)', 'Visual: live monitoring (/7)', 'Visual: whisper/barge/takeover (/6)',
  'Checklist: contact center call', 'Checklist: AI Transcripts', 'Checklist: AI Live Coach Cards',
  'Checklist: analytics', 'Checklist: live monitoring', 'Checklist: whisper/barge/takeover',
  'EC: Live CSAT/sentiment', 'EC: AI Scorecards', 'EC: AI Playbooks', 'EC: Custom Moments',
  'EC: Personalized talk track', 'Summary', 'What went well', 'Required improvements', 'Recommendation'
];

var SCORING_SYSTEM_PROMPT = [
  'Score a Dialpad SMB Contact Center capstone demo. Required score is 100 points.',
  '',
  'A. Talk Track (50 pts): Opening/SMB (10), Phone call (6), AI Transcripts (8), Coach Cards (8), Analytics (6), Monitoring (6), Whisper/barge/takeover (6).',
  'B. Visual Evidence (40 pts): Contact center (7), AI Transcripts (7), Coach Cards (7), Analytics (6), Monitoring (7), Whisper/barge/takeover (6).',
  'C. Completeness (10 pts): Transcript (5), Frame analysis (5).',
  'Extra Credit (up to 15): CSAT (3), Scorecards (3), Playbooks (3), Custom Moments (3), Personalized talk (3).',
  '',
  'Evidence: Evidence verified | Mentioned only | Missing | Unable to assess.',
  'Pass: Strong Pass (90+) | Pass (75-89) | Needs Practice (60-74) | Redo Required (below 60).',
  '',
  'Point values in each breakdown must stay within the ranges above, and the totals must add up.',
  'requiredScore = sum of scoreBreakdown; finalScore = requiredScore + extraCredit.'
].join('\n');

var FRAME_PROMPT =
  'These are screenshots sampled from a Dialpad SMB Contact Center demo recording. For each frame, list any ' +
  'visible evidence of these categories: contact center call UI, AI Transcripts, AI Live Coach Cards, Analytics, ' +
  'live monitoring/listen, whisper/barge/takeover, Live CSAT/sentiment, AI Scorecards, AI Playbooks, Custom Moments. ' +
  'Only report what is actually visible on screen. Use the frame labels given above each image.';

// ---------- JSON schemas for the model's structured output ----------

function intFields_(names) {
  var props = {};
  names.forEach(function (n) { props[n] = { type: 'integer' }; });
  return { type: 'object', properties: props, required: names, additionalProperties: false };
}

var CHECKLIST_KEYS = ['contactCenterCall', 'aiTranscripts', 'aiLiveCoachCards', 'analyticsOverview', 'liveMonitoringListen', 'whisperBargeTakeover'];
var EVIDENCE_LABELS = ['Evidence verified', 'Mentioned only', 'Missing', 'Unable to assess'];

var FRAME_SCHEMA = {
  type: 'object',
  properties: {
    evidence: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          frame: { type: 'string' },
          description: { type: 'string' }
        },
        required: ['category', 'confidence', 'frame', 'description'],
        additionalProperties: false
      }
    }
  },
  required: ['evidence'],
  additionalProperties: false
};

var SCORE_SCHEMA = (function () {
  var checklistProps = {};
  CHECKLIST_KEYS.forEach(function (k) { checklistProps[k] = { type: 'string', enum: EVIDENCE_LABELS }; });
  return {
    type: 'object',
    properties: {
      requiredScore: { type: 'integer' },
      extraCredit: { type: 'integer' },
      finalScore: { type: 'integer' },
      result: { type: 'string', enum: ['Strong Pass', 'Pass', 'Needs Practice', 'Redo Required'] },
      assessmentSummary: { type: 'string' },
      scoreBreakdown: intFields_([
        'openingAndSmbContext', 'contactCenterCallTalkTrack', 'aiTranscriptsTalkTrack',
        'aiLiveCoachCardsTalkTrack', 'analyticsTalkTrack', 'liveMonitoringTalkTrack',
        'whisperBargeTakeoverTalkTrack', 'visualEvidence', 'submissionCompleteness'
      ]),
      visualEvidenceBreakdown: intFields_(CHECKLIST_KEYS),
      requiredDemoChecklist: { type: 'object', properties: checklistProps, required: CHECKLIST_KEYS, additionalProperties: false },
      extraCreditBreakdown: intFields_(['liveCsatOrSentiment', 'aiScorecards', 'aiPlaybooks', 'customMoments', 'personalizedTalkTrack']),
      whatWentWell: { type: 'array', items: { type: 'string' } },
      requiredImprovements: { type: 'array', items: { type: 'string' } },
      finalRecommendation: { type: 'string' },
      screenshotSummaryForSubmission: { type: 'string' }
    },
    required: [
      'requiredScore', 'extraCredit', 'finalScore', 'result', 'assessmentSummary', 'scoreBreakdown',
      'visualEvidenceBreakdown', 'requiredDemoChecklist', 'extraCreditBreakdown', 'whatWentWell',
      'requiredImprovements', 'finalRecommendation', 'screenshotSummaryForSubmission'
    ],
    additionalProperties: false
  };
})();

// ---------- Web app entry points ----------

function doGet() {
  return json_({ ok: true, service: 'capstone-scorer' });
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var props = PropertiesService.getScriptProperties();
    var code = props.getProperty('ACCESS_CODE');
    if (!code || req.accessCode !== code) return json_({ ok: false, error: 'Invalid access code.' });

    if (req.action === 'checkCode') return json_({ ok: true });
    if (req.action === 'transcribe') return json_({ ok: true, text: transcribe_(req.audio) });
    if (req.action === 'analyzeFrames') return json_({ ok: true, result: analyzeFrames_(req.frames || []) });
    if (req.action === 'score') {
      var score = scoreSubmission_(req);
      appendRow_(req, score, '');
      return json_({ ok: true, score: score });
    }
    if (req.action === 'logFailure') {
      appendRow_(req, null, String(req.error || 'Unknown error').slice(0, 1000));
      return json_({ ok: true });
    }
    return json_({ ok: false, error: 'Unknown action.' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

// ---------- OpenAI calls ----------

function transcribe_(audioBase64) {
  if (!audioBase64) throw new Error('No audio received.');
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('OPENAI_API_KEY');
  if (!key) throw new Error('OPENAI_API_KEY is not set in Script properties.');
  var blob = Utilities.newBlob(Utilities.base64Decode(audioBase64), 'audio/wav', 'chunk.wav');
  var resp = UrlFetchApp.fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'post',
    headers: { Authorization: 'Bearer ' + key },
    payload: {
      file: blob,
      model: props.getProperty('OPENAI_TRANSCRIBE_MODEL') || DEFAULT_TRANSCRIBE_MODEL,
      prompt: TRANSCRIBE_PROMPT,
      response_format: 'json'
    },
    muteHttpExceptions: true
  });
  var text = resp.getContentText();
  var data = JSON.parse(text);
  if (resp.getResponseCode() !== 200) throw new Error('OpenAI transcription error ' + resp.getResponseCode() + ': ' + ((data.error && data.error.message) || text.slice(0, 300)));
  return (data.text || '').trim();
}

function analyzeFrames_(frames) {
  if (!frames.length) return { evidence: [] };
  var content = [];
  frames.forEach(function (f) {
    content.push({ type: 'text', text: 'Frame ' + f.label });
    content.push({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + f.data, detail: 'high' } });
  });
  content.push({ type: 'text', text: FRAME_PROMPT });
  return callModel_([{ role: 'user', content: content }], FRAME_SCHEMA, 'frame_evidence');
}

function scoreSubmission_(req) {
  var payload = {
    learnerName: req.learnerName,
    partnerTeam: req.partnerTeam,
    videoFilename: req.videoFilename,
    transcript: req.transcript || '',
    frameAnalysis: req.frameAnalysis || {}
  };
  return callModel_([
    { role: 'system', content: SCORING_SYSTEM_PROMPT },
    { role: 'user', content: JSON.stringify(payload) }
  ], SCORE_SCHEMA, 'capstone_score');
}

function callModel_(messages, schema, schemaName) {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('OPENAI_API_KEY');
  if (!key) throw new Error('OPENAI_API_KEY is not set in Script properties.');
  var body = {
    model: props.getProperty('OPENAI_MODEL') || DEFAULT_MODEL,
    messages: messages,
    max_completion_tokens: 16000,
    reasoning_effort: 'low', // keeps each call well inside Apps Script's ~60s fetch limit
    response_format: { type: 'json_schema', json_schema: { name: schemaName, strict: true, schema: schema } }
  };
  var resp = post_(key, body);
  // Some models don't accept reasoning_effort; retry once without it.
  if (resp.status === 400 && /reasoning_effort/.test(resp.text)) {
    delete body.reasoning_effort;
    resp = post_(key, body);
  }
  var data = JSON.parse(resp.text);
  if (resp.status !== 200) throw new Error('OpenAI API error ' + resp.status + ': ' + ((data.error && data.error.message) || resp.text.slice(0, 300)));
  var choice = data.choices && data.choices[0];
  if (!choice) throw new Error('OpenAI returned no answer.');
  if (choice.message.refusal) throw new Error('The model declined to process this request.');
  if (choice.finish_reason === 'length') throw new Error('The model response was cut off.');
  return JSON.parse(choice.message.content);
}

function post_(key, body) {
  var resp = UrlFetchApp.fetch('https://api.openai.com/v1/chat/completions', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + key },
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });
  return { status: resp.getResponseCode(), text: resp.getContentText() };
}

// ---------- Sheet ----------

function appendRow_(req, score, error) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  var s = score || {};
  var b = s.scoreBreakdown || {}, v = s.visualEvidenceBreakdown || {};
  var c = s.requiredDemoChecklist || {}, x = s.extraCreditBreakdown || {};
  var list = function (a) { return (a || []).map(function (t, i) { return (i + 1) + '. ' + t; }).join('\n'); };
  sheet.appendRow([
    new Date().toISOString(), req.submittedAt || '', req.submissionId || '', req.learnerName || '', req.learnerEmail || '',
    req.partnerTeam || '', req.recordingLink || '', req.videoFilename || '', error ? 'failed' : 'complete', error,
    s.result, s.requiredScore, s.extraCredit, s.finalScore,
    b.openingAndSmbContext, b.contactCenterCallTalkTrack, b.aiTranscriptsTalkTrack,
    b.aiLiveCoachCardsTalkTrack, b.analyticsTalkTrack, b.liveMonitoringTalkTrack,
    b.whisperBargeTakeoverTalkTrack, b.visualEvidence, b.submissionCompleteness,
    v.contactCenterCall, v.aiTranscripts, v.aiLiveCoachCards, v.analyticsOverview, v.liveMonitoringListen, v.whisperBargeTakeover,
    c.contactCenterCall, c.aiTranscripts, c.aiLiveCoachCards, c.analyticsOverview, c.liveMonitoringListen, c.whisperBargeTakeover,
    x.liveCsatOrSentiment, x.aiScorecards, x.aiPlaybooks, x.customMoments, x.personalizedTalkTrack,
    s.assessmentSummary, list(s.whatWentWell), list(s.requiredImprovements), s.finalRecommendation
  ]);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Run this once from the Apps Script editor (select "authorize" > Run) to grant the script
// permission to contact OpenAI and edit the sheet. It also checks that the API key works.
function authorize() {
  SpreadsheetApp.getActiveSpreadsheet().getName();
  var key = PropertiesService.getScriptProperties().getProperty('OPENAI_API_KEY');
  var resp = UrlFetchApp.fetch('https://api.openai.com/v1/models', {
    headers: { Authorization: 'Bearer ' + key },
    muteHttpExceptions: true
  });
  Logger.log('OpenAI responded with status ' + resp.getResponseCode() + (resp.getResponseCode() === 200 ? ' (key works)' : ': ' + resp.getContentText().slice(0, 200)));
}
