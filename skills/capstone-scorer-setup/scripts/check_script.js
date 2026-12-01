#!/usr/bin/env node
// Checks a Capstone Scorer Code.gs after rubric edits, without Google or OpenAI.
//   node check_script.js Code.gs
// Verifies: the file parses; SCORE_SCHEMA is valid for OpenAI strict mode; every score field in
// SCORE_SCHEMA is written to the sheet by appendRow_; the sheet row has exactly as many columns
// as HEADERS. Prints the rubric outline so it can be shown to the manager.
const fs = require('fs');
const vm = require('vm');

const file = process.argv[2];
if (!file) { console.error('usage: node check_script.js Code.gs'); process.exit(2); }
const problems = [];
const ctx = {};
try {
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(file, 'utf8') + '\n;this.__s = { SCORE_SCHEMA, HEADERS, SCORING_SYSTEM_PROMPT, appendRow_ };', ctx);
} catch (e) {
  console.error('The script has a syntax error, so Apps Script would not save or run it:\n  ' + e.message);
  process.exit(1);
}
const { SCORE_SCHEMA, HEADERS, SCORING_SYSTEM_PROMPT, appendRow_ } = ctx.__s;

// 1. Strict-schema rules: every object lists all its properties as required and forbids extras.
function walk(schema, path) {
  if (schema.type === 'object') {
    const props = Object.keys(schema.properties || {});
    if (!props.length) problems.push(`${path}: an object needs at least one field.`);
    if (schema.additionalProperties !== false) problems.push(`${path}: needs additionalProperties: false.`);
    const req = schema.required || [];
    props.filter(p => !req.includes(p)).forEach(p => problems.push(`${path}.${p}: missing from "required".`));
    req.filter(r => !props.includes(r)).forEach(r => problems.push(`${path}: "required" lists "${r}" but there is no such field.`));
    props.forEach(p => walk(schema.properties[p], `${path}.${p}`));
  } else if (schema.type === 'array') {
    walk(schema.items || {}, `${path}[]`);
  } else if (!['string', 'integer', 'number', 'boolean'].includes(schema.type)) {
    problems.push(`${path}: unknown type "${schema.type}".`);
  }
}
walk(SCORE_SCHEMA, 'SCORE_SCHEMA');

// 2. Build a fake score with a unique marker in every field, run appendRow_, and see what lands.
let n = 1000;
const markers = {};
function fake(schema, path) {
  if (schema.type === 'object') {
    const o = {};
    Object.keys(schema.properties).forEach(k => { o[k] = fake(schema.properties[k], `${path}.${k}`); });
    return o;
  }
  if (schema.type === 'array') return [fake(schema.items, path + '[]')];
  const v = schema.type === 'string' ? (schema.enum ? schema.enum[0] + '#' + (++n) : 'text#' + (++n)) : ++n;
  markers[path] = v;
  return v;
}
const score = fake(SCORE_SCHEMA, 'score');
let row = null;
const sheet = { getLastRow: () => 1, appendRow: r => { row = r; }, setFrozenRows() {} };
ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheets: () => [sheet] }) };
try {
  appendRow_({ submissionId: 'id' }, score, '');
} catch (e) {
  problems.push('appendRow_ crashed with a sample score: ' + e.message);
}
if (row) {
  const flat = row.map(String).join('\u0001');
  Object.entries(markers).forEach(([path, v]) => {
    if (path === 'score.screenshotSummaryForSubmission') return; // shown on the page only
    if (!flat.includes(String(v))) problems.push(`${path} is scored but never written to the sheet (add it to appendRow_ and HEADERS).`);
  });
  if (row.length !== HEADERS.length) problems.push(`The sheet row has ${row.length} values but HEADERS has ${HEADERS.length} column names; they must line up one-to-one.`);
}

// 3. Outline for the manager.
console.log('Scoring prompt:\n' + SCORING_SYSTEM_PROMPT.split('\n').map(l => '  ' + l).join('\n'));
console.log(`\nSheet columns: ${HEADERS.length}`);
if (problems.length) {
  console.log('\nProblems found:\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log('\nAll checks passed.');
