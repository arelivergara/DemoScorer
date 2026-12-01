# Customizing the rubric in a manager's copy of Code.gs

Only ever edit the manager's own copy, in the working folder. The template, `assets/Code.gs` (the owner's working script), stays untouched.

The rubric appears in several places in `Code.gs`, and they must agree with each other. After every edit, run `node <skill-dir>/scripts/check_script.js Code.gs`. It catches the usual mistakes: a scored item that never reaches the sheet, a header row that no longer lines up, an invalid schema, or a syntax error.

## Where each piece lives

| What | Where in Code.gs | Notes |
|---|---|---|
| Point values, section totals, pass levels | `SCORING_SYSTEM_PROMPT` | Plain text the AI reads. Most rubric changes live here. Keep the "requiredScore = sum…" line accurate. |
| Result labels | `SCORE_SCHEMA` → `result.enum` | Must match the labels named in the "Pass:" line of the prompt. |
| Talk-track and section scores | `SCORE_SCHEMA` → `scoreBreakdown` (list of keys) | Each key gets an integer. `visualEvidence` and `submissionCompleteness` are section totals. |
| Visual items and checklist | `CHECKLIST_KEYS` | Used by both `visualEvidenceBreakdown` (points) and `requiredDemoChecklist` (evidence label). |
| Extra credit items | `SCORE_SCHEMA` → `extraCreditBreakdown` (list of keys) | |
| Sheet columns | `HEADERS` and the array in `appendRow_` | Same order, same count. A new key must be added to both. |
| What screenshots are checked for | `FRAME_PROMPT` | List any new on-screen items here. |
| Words the transcriber should expect | `TRANSCRIBE_PROMPT` | Add product names learners will say. |
| Maximums in the sheet headers | `HEADERS` text, for example `'Required score (/100)'` | Update the numbers when totals change. |

The website needs no changes. It lists every key in `scoreBreakdown`, `visualEvidenceBreakdown`, `requiredDemoChecklist` and `extraCreditBreakdown` automatically, turning camelCase into words: `aiAgentDemo` becomes "Ai Agent Demo". Pick keys that read well that way.

## Common changes

**Change point values or pass levels.** Edit the numbers in `SCORING_SYSTEM_PROMPT`, keeping section totals consistent with their items. Update the `(/N)` maximums in `HEADERS`. If the required total changes from 100, update the first prompt line and the `Required score` and `Final score` headers.

**Rename a pass level.** Change it in the prompt's "Pass:" line and in `result.enum`.

**Add a talk-track item.** For example, "Ai Agent explanation, 5 pts":
1. Add it to the Talk Track line in `SCORING_SYSTEM_PROMPT` and adjust the section and overall totals.
2. Add the key `aiAgentTalkTrack` to the `scoreBreakdown` list in `SCORE_SCHEMA`.
3. Add a header such as `'Ai Agent talk track (/5)'` to `HEADERS`, and `b.aiAgentTalkTrack` at the matching position in `appendRow_`.
4. Add the term to `TRANSCRIBE_PROMPT`.

**Add a visual item.** Add a key to `CHECKLIST_KEYS`. It feeds both the points and the checklist. Then:
- Add it to the prompt's Visual Evidence line.
- Add it to `FRAME_PROMPT`.
- Add two headers, `'Visual: … (/N)'` and `'Checklist: …'`.
- Add two `appendRow_` entries, `v.key` in the visual group and `c.key` in the checklist group, each at the matching position.

**Add or remove extra credit.** Edit the `extraCreditBreakdown` list, the prompt's Extra Credit line and its maximum, the `EC: …` headers, the `x.key` entries in `appendRow_`, and the `Extra credit (/N)` and `Final score (/N)` headers. Keep at least one extra-credit item: the strict schema rejects an empty object. If they want no extra credit, keep one item and tell the AI in the prompt to always give it 0.

**Remove an item.** Reverse the steps for adding one, everywhere it appears, and fix the totals.

## Writing good rubric text

The AI grades against the prompt's words, so concrete wording scores more consistently. Next to each item in the prompt, a short "what earns full points" note helps. For example: `AI Transcripts (8): explains how transcripts and AI insights help an SMB manager`. Splitting "explains X" (talk track) from "shows X" (visual) also scores more reliably than one combined item.

Show the manager the new rubric as a readable table, not code, and get their OK before they paste the script.
