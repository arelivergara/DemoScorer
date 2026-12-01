/**
 * Capstone Video Scorer – server side (Google Apps Script, bound to the score sheet).
 *
 * The GitHub Pages site sends audio chunks, screenshots and learner details here. This script keeps
 * the OpenAI API key secret, transcribes the audio, asks the model to review the screenshots and
 * score the demo against RUBRIC (below), appends a row to the sheet, and returns the score.
 *
 * Setup: Project Settings > Script properties:
 *   OPENAI_API_KEY          (required)
 *   ACCESS_CODE             (required – learners type this on the site)
 *   OPENAI_MODEL            (optional, default gpt-5.6-terra)
 *   OPENAI_TRANSCRIBE_MODEL (optional, default gpt-4o-transcribe)
 * Run `authorize` once from the editor, then Deploy > New deployment > Web app,
 * Execute as: Me, Who has access: Anyone.
 *
 * To change what is scored, edit only the RUBRIC block. Points are added up by this script, so the
 * totals always match the rubric. The sheet's header row updates itself on the next submission.
 */

// ===== RUBRIC START =====
var RUBRIC = {
  "title": "Dialpad SMB Contact Center capstone demo",
  "vocabulary": "AI Transcripts, AI Live Coach Cards, Real-Time Assist, Analytics, live monitoring, whisper, barge, takeover, AI Scorecards, AI Playbooks, Custom Moments, Live CSAT, SMB customer pain points",
  "sections": [
    {
      "name": "Talk Track",
      "source": "transcript",
      "criteria": [
        { "id": "openingSmb", "label": "Opening and SMB context", "points": 10, "lookFor": "Introduces the audience, an SMB scenario and its pain points, and an agenda." },
        { "id": "callTalkTrack", "label": "Phone call / contact center talk track", "points": 6, "lookFor": "Explains the contact center call flow and why it matters to the SMB." },
        { "id": "aiTranscriptsTalk", "label": "AI Transcripts explanation", "points": 8, "lookFor": "Explains AI Transcripts and the value of transcripts and AI insights." },
        { "id": "coachCardsTalk", "label": "AI Live Coach Cards explanation", "points": 8, "lookFor": "Explains Live Coach Cards, what triggers them and the real-time coaching value." },
        { "id": "analyticsTalk", "label": "Analytics explanation", "points": 6, "lookFor": "Connects analytics KPIs to SMB outcomes." },
        { "id": "monitoringTalk", "label": "Live monitoring explanation", "points": 6, "lookFor": "Explains live monitoring / listen-in for supervisors." },
        { "id": "whisperBargeTalk", "label": "Whisper / barge / takeover explanation", "points": 6, "lookFor": "Explains when a supervisor would whisper, barge or take over a call." }
      ]
    },
    {
      "name": "Visual Evidence",
      "source": "screenshots",
      "criteria": [
        { "id": "callVisual", "label": "Contact center call shown", "points": 7, "lookFor": "Contact center workspace with an active call." },
        { "id": "aiTranscriptsVisual", "label": "AI Transcript shown", "points": 7, "lookFor": "A live or post-call AI transcript on screen." },
        { "id": "coachCardsVisual", "label": "AI Live Coach Card shown", "points": 7, "lookFor": "A Live Coach Card appearing during a call." },
        { "id": "analyticsVisual", "label": "Analytics shown", "points": 6, "lookFor": "Analytics or dashboard screens." },
        { "id": "monitoringVisual", "label": "Live monitoring shown", "points": 7, "lookFor": "Supervisor listening in to a live call." },
        { "id": "whisperBargeVisual", "label": "Whisper / barge / takeover shown", "points": 6, "lookFor": "Whisper, barge or takeover controls being used." }
      ]
    },
    {
      "name": "Submission Completeness",
      "source": "both",
      "criteria": [
        { "id": "transcriptUsable", "label": "Clear, usable audio", "points": 5, "lookFor": "The transcript is clear enough to follow the talk track." },
        { "id": "screensUsable", "label": "Clear, readable screen recording", "points": 5, "lookFor": "Screenshots are readable and show the product." }
      ]
    }
  ],
  "extraCredit": [
    { "id": "liveCsat", "label": "Live CSAT / sentiment", "points": 3, "lookFor": "Shows or explains live CSAT or sentiment." },
    { "id": "aiScorecards", "label": "AI Scorecards", "points": 3, "lookFor": "Shows or explains AI Scorecards." },
    { "id": "aiPlaybooks", "label": "AI Playbooks", "points": 3, "lookFor": "Shows or explains AI Playbooks." },
    { "id": "customMoments", "label": "Custom Moments", "points": 3, "lookFor": "Shows or explains Custom Moments." },
    { "id": "personalized", "label": "Personalized talk track", "points": 3, "lookFor": "Tailors the story to a specific customer rather than a generic script." }
  ],
  "resultBands": [
    { "label": "Strong Pass", "minPercent": 90 },
    { "label": "Pass", "minPercent": 75 },
    { "label": "Needs Practice", "minPercent": 60 },
    { "label": "Redo Required", "minPercent": 0 }
  ],
  "scoringNotes": "Be fair but strict: give full points only when the evidence is clear. 'Mentioned only' items get partial credit at most. If the audio or screen is unclear, say so in the feedback rather than guessing."
};
// ===== RUBRIC END =====

var DEFAULT_MODEL = 'gpt-5.6-terra';
var DEFAULT_TRANSCRIBE_MODEL = 'gpt-4o-transcribe';
var EVIDENCE_LABELS = ['Evidence verified', 'Mentioned only', 'Missing', 'Unable to assess'];
var BASE_HEADERS = ['Scored at', 'Submitted at', 'Submission ID', 'Learner name', 'Learner email', 'Partner / team',
  'Recording link', 'Video file', 'Status', 'Error'];

// ---------- Rubric helpers ----------

function allCriteria_() {
  var list = [];
  RUBRIC.sections.forEach(function (s) { s.criteria.forEach(function (c) { list.push({ section: s.name, c: c }); }); });
  return list;
}

function requiredMax_() {
  return allCriteria_().reduce(function (a, x) { return a + x.c.points; }, 0);
}

function extraMax_() {
  return (RUBRIC.extraCredit || []).reduce(function (a, c) { return a + c.points; }, 0);
}

function headers_() {
  var h = BASE_HEADERS.concat(['Result', 'Required score (/' + requiredMax_() + ')', 'Extra credit (/' + extraMax_() + ')',
    'Final score (/' + (requiredMax_() + extraMax_()) + ')']);
  RUBRIC.sections.forEach(function (s) {
    h.push(s.name + ' total');
    s.criteria.forEach(function (c) { h.push(s.name + ': ' + c.label + ' (/' + c.points + ')'); });
  });
  (RUBRIC.extraCredit || []).forEach(function (c) { h.push('Extra credit: ' + c.label + ' (/' + c.points + ')'); });
  allCriteria_().forEach(function (x) { h.push('Evidence: ' + x.c.label); });
  return h.concat(['Summary', 'What went well', 'Required improvements', 'Recommendation']);
}

function rubricText_() {
  var lines = ['Rubric for a ' + RUBRIC.title + '. Required score: ' + requiredMax_() + ' points. Extra credit: up to ' + extraMax_() + ' points.', ''];
  RUBRIC.sections.forEach(function (s) {
    var total = s.criteria.reduce(function (a, c) { return a + c.points; }, 0);
    var src = s.source === 'transcript' ? 'judge from the transcript' : s.source === 'screenshots' ? 'judge from the screenshot evidence' : 'judge from transcript and screenshots';
    lines.push(s.name + ' (' + total + ' pts, ' + src + '):');
    s.criteria.forEach(function (c) { lines.push('- ' + c.id + ': ' + c.label + ' (0-' + c.points + '). ' + (c.lookFor || '')); });
    lines.push('');
  });
  if ((RUBRIC.extraCredit || []).length) {
    lines.push('Extra credit:');
    RUBRIC.extraCredit.forEach(function (c) { lines.push('- ' + c.id + ': ' + c.label + ' (0-' + c.points + '). ' + (c.lookFor || '')); });
    lines.push('');
  }
  lines.push('Evidence labels: ' + EVIDENCE_LABELS.join(' | ') + '.');
  if (RUBRIC.scoringNotes) lines.push(RUBRIC.scoringNotes);
  lines.push('Give each criterion whole-number points within its range. Totals are calculated for you.');
  return lines.join('\n');
}

function criterionSchema_(max) {
  return {
    type: 'object',
    properties: {
      points: { type: 'integer', description: '0 to ' + max },
      evidence: { type: 'string', enum: EVIDENCE_LABELS },
      note: { type: 'string' }
    },
    required: ['points', 'evidence', 'note'],
    additionalProperties: false
  };
}

function scoreSchema_() {
  var crit = {}, critIds = [], ec = {}, ecIds = [];
  allCriteria_().forEach(function (x) { crit[x.c.id] = criterionSchema_(x.c.points); critIds.push(x.c.id); });
  (RUBRIC.extraCredit || []).forEach(function (c) { ec[c.id] = criterionSchema_(c.points); ecIds.push(c.id); });
  var schema = {
    type: 'object',
    properties: {
      criteria: { type: 'object', properties: crit, required: critIds, additionalProperties: false },
      assessmentSummary: { type: 'string' },
      whatWentWell: { type: 'array', items: { type: 'string' } },
      requiredImprovements: { type: 'array', items: { type: 'string' } },
      finalRecommendation: { type: 'string' },
      screenshotSummaryForSubmission: { type: 'string' }
    },
    required: ['criteria', 'assessmentSummary', 'whatWentWell', 'requiredImprovements',
      'finalRecommendation', 'screenshotSummaryForSubmission'],
    additionalProperties: false
  };
  if (ecIds.length) { // an empty object schema is not allowed, so only add extra credit when there is some
    schema.properties.extraCredit = { type: 'object', properties: ec, required: ecIds, additionalProperties: false };
    schema.required.push('extraCredit');
  }
  return schema;
}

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

function clamp_(n, max) {
  n = Math.round(Number(n) || 0);
  return Math.max(0, Math.min(max, n));
}

// Turn the model's per-criterion answers into totals, a result band and a display-ready report.
function buildScore_(raw) {
  var sections = RUBRIC.sections.map(function (s) {
    var items = s.criteria.map(function (c) {
      var r = (raw.criteria || {})[c.id] || {};
      return { id: c.id, label: c.label, points: clamp_(r.points, c.points), max: c.points, evidence: r.evidence || 'Unable to assess', note: r.note || '' };
    });
    return {
      name: s.name,
      earned: items.reduce(function (a, i) { return a + i.points; }, 0),
      max: items.reduce(function (a, i) { return a + i.max; }, 0),
      items: items
    };
  });
  var ecItems = (RUBRIC.extraCredit || []).map(function (c) {
    var r = (raw.extraCredit || {})[c.id] || {};
    return { id: c.id, label: c.label, points: clamp_(r.points, c.points), max: c.points, evidence: r.evidence || 'Unable to assess', note: r.note || '' };
  });
  var required = sections.reduce(function (a, s) { return a + s.earned; }, 0);
  var reqMax = requiredMax_();
  var extra = ecItems.reduce(function (a, i) { return a + i.points; }, 0);
  var pct = reqMax ? (required / reqMax) * 100 : 0;
  var bands = RUBRIC.resultBands.slice().sort(function (a, b) { return b.minPercent - a.minPercent; });
  var result = (bands.filter(function (b) { return pct >= b.minPercent; })[0] || bands[bands.length - 1]).label;
  return {
    result: result,
    requiredScore: required,
    requiredMax: reqMax,
    extraCredit: extra,
    extraMax: extraMax_(),
    finalScore: required + extra,
    finalMax: reqMax + extraMax_(),
    sections: sections,
    extraCreditItems: ecItems,
    assessmentSummary: raw.assessmentSummary,
    whatWentWell: raw.whatWentWell || [],
    requiredImprovements: raw.requiredImprovements || [],
    finalRecommendation: raw.finalRecommendation,
    screenshotSummaryForSubmission: raw.screenshotSummaryForSubmission
  };
}

// ---------- Web app entry points ----------

function doGet() {
  return json_({ ok: true, service: 'capstone-scorer', rubric: RUBRIC.title });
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
      var score = buildScore_(scoreSubmission_(req));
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

function apiKey_() {
  var key = PropertiesService.getScriptProperties().getProperty('OPENAI_API_KEY');
  if (!key) throw new Error('OPENAI_API_KEY is not set in Script properties.');
  return key;
}

function transcribe_(audioBase64) {
  if (!audioBase64) throw new Error('No audio received.');
  var props = PropertiesService.getScriptProperties();
  var blob = Utilities.newBlob(Utilities.base64Decode(audioBase64), 'audio/wav', 'chunk.wav');
  var resp = UrlFetchApp.fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'post',
    headers: { Authorization: 'Bearer ' + apiKey_() },
    payload: {
      file: blob,
      model: props.getProperty('OPENAI_TRANSCRIBE_MODEL') || DEFAULT_TRANSCRIBE_MODEL,
      prompt: 'This is a ' + RUBRIC.title + '. The speaker may mention: ' + (RUBRIC.vocabulary || '') + '.',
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
  var labels = allCriteria_().filter(function (x) { return x.c && x.c.label; }).map(function (x) { return x.c.label; })
    .concat((RUBRIC.extraCredit || []).map(function (c) { return c.label; }));
  var content = [];
  frames.forEach(function (f) {
    content.push({ type: 'text', text: 'Frame ' + f.label });
    content.push({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + f.data, detail: 'high' } });
  });
  content.push({
    type: 'text',
    text: 'These are screenshots sampled from a ' + RUBRIC.title + ' recording. For each frame, list any visible evidence ' +
      'related to these rubric items: ' + labels.join('; ') + '. Only report what is actually visible on screen. ' +
      'Use the frame labels given above each image.'
  });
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
    { role: 'system', content: 'You score recorded product demos for a training program.\n\n' + rubricText_() },
    { role: 'user', content: JSON.stringify(payload) }
  ], scoreSchema_(), 'capstone_score');
}

function callModel_(messages, schema, schemaName) {
  var key = apiKey_();
  var body = {
    model: PropertiesService.getScriptProperties().getProperty('OPENAI_MODEL') || DEFAULT_MODEL,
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
  var headers = headers_();
  var current = sheet.getLastRow() > 0 ? sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0] : [];
  if (current.join('\u0001') !== headers.join('\u0001')) {
    if (sheet.getLastColumn() > headers.length) sheet.getRange(1, headers.length + 1, 1, sheet.getLastColumn() - headers.length).clearContent();
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  var row = [new Date().toISOString(), req.submittedAt || '', req.submissionId || '', req.learnerName || '', req.learnerEmail || '',
    req.partnerTeam || '', req.recordingLink || '', req.videoFilename || '', error ? 'failed' : 'complete', error];
  var s = score;
  var list = function (a) { return (a || []).map(function (t, i) { return (i + 1) + '. ' + t; }).join('\n'); };
  if (s) {
    row.push(s.result, s.requiredScore, s.extraCredit, s.finalScore);
    s.sections.forEach(function (sec) { row.push(sec.earned); sec.items.forEach(function (i) { row.push(i.points); }); });
    s.extraCreditItems.forEach(function (i) { row.push(i.points); });
    s.sections.forEach(function (sec) { sec.items.forEach(function (i) { row.push(i.evidence); }); });
    row.push(s.assessmentSummary, list(s.whatWentWell), list(s.requiredImprovements), s.finalRecommendation);
  }
  sheet.appendRow(row);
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
  Logger.log('Rubric: ' + RUBRIC.title + ' – required ' + requiredMax_() + ' pts, extra credit ' + extraMax_() + ' pts.');
}
