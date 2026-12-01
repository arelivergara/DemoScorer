// Paste into the tracking sheet: Extensions > Apps Script. Then Deploy > New deployment > Web app,
// Execute as: Me, Who has access: Anyone. Put the web app URL in SHEET_WEBHOOK_URL on the server.
// Set the same secret here (Project Settings > Script properties > SHEET_SECRET) and in SHEET_WEBHOOK_SECRET.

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

function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var secret = PropertiesService.getScriptProperties().getProperty('SHEET_SECRET');
  if (!secret || data.secret !== secret) {
    return json_({ ok: false, error: 'bad secret' });
  }
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  var s = data.score || {};
  var b = s.scoreBreakdown || {}, v = s.visualEvidenceBreakdown || {};
  var c = s.requiredDemoChecklist || {}, x = s.extraCreditBreakdown || {};
  var list = function (a) { return (a || []).map(function (t, i) { return (i + 1) + '. ' + t; }).join('\n'); };
  sheet.appendRow([
    data.scoredAt, data.submittedAt, data.submissionId, data.learnerName, data.learnerEmail, data.partnerTeam,
    data.recordingLink, data.videoFilename, data.status, data.error,
    s.result, s.requiredScore, s.extraCredit, s.finalScore,
    b.openingAndSmbContext, b.contactCenterCallTalkTrack, b.aiTranscriptsTalkTrack,
    b.aiLiveCoachCardsTalkTrack, b.analyticsTalkTrack, b.liveMonitoringTalkTrack,
    b.whisperBargeTakeoverTalkTrack, b.visualEvidence, b.submissionCompleteness,
    v.contactCenterCall, v.aiTranscripts, v.aiLiveCoachCards, v.analyticsOverview, v.liveMonitoringListen, v.whisperBargeTakeover,
    c.contactCenterCall, c.aiTranscripts, c.aiLiveCoachCards, c.analyticsOverview, c.liveMonitoringListen, c.whisperBargeTakeover,
    x.liveCsatOrSentiment, x.aiScorecards, x.aiPlaybooks, x.customMoments, x.personalizedTalkTrack,
    s.assessmentSummary, list(s.whatWentWell), list(s.requiredImprovements), s.finalRecommendation
  ]);
  return json_({ ok: true });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
