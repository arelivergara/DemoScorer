# Rubric format

The rubric is a JSON object assigned to `var RUBRIC` between the `RUBRIC START` and `RUBRIC END` markers in `Code.gs`. Use `scripts/rubric_tool.py` to read and write it; it validates before writing, so you never hand a manager a broken script.

```json
{
  "title": "Dialpad SMB Contact Center capstone demo",
  "vocabulary": "AI Transcripts, AI Live Coach Cards, whisper, barge, takeover",
  "sections": [
    {
      "name": "Talk Track",
      "source": "transcript",
      "criteria": [
        { "id": "openingSmb", "label": "Opening and SMB context", "points": 10,
          "lookFor": "Introduces the audience, an SMB scenario and its pain points, and an agenda." }
      ]
    }
  ],
  "extraCredit": [
    { "id": "aiPlaybooks", "label": "AI Playbooks", "points": 3, "lookFor": "Shows or explains AI Playbooks." }
  ],
  "resultBands": [
    { "label": "Pass", "minPercent": 75 },
    { "label": "Redo Required", "minPercent": 0 }
  ],
  "scoringNotes": "Be fair but strict..."
}
```

| Field | Meaning | Rules |
|---|---|---|
| `title` | What is being demoed. Used in every AI prompt. | Required. |
| `vocabulary` | Product terms learners will say. Helps transcription spell them right. | Optional, comma-separated. |
| `sections[].name` | Heading on the report and in the sheet. | Required. |
| `sections[].source` | Where the AI should look: `transcript` (what's said), `screenshots` (what's shown), `both`. | One of the three. |
| `criteria[].id` | Internal key. The manager never sees it. | Starts with a letter, letters and digits only, unique across the whole rubric (sections and extra credit). |
| `criteria[].label` | What the manager and learner see. | Required. Keep it short (under ~40 characters): it becomes a sheet column header. |
| `criteria[].points` | Maximum points. | Whole number 1–100. |
| `criteria[].lookFor` | What earns full points. The AI grades against this sentence. | Optional but strongly recommended; one concrete sentence. |
| `extraCredit[]` | Same shape as criteria; adds on top of the required score. | Optional; can be an empty list. |
| `resultBands[]` | Result labels by percent of the *required* score. | At least one band; one must have `minPercent: 0`. |
| `scoringNotes` | Extra grading guidance (strictness, partial credit). | Optional. |

Notes:

- The required total is the sum of all section criteria. It does not need to be 100: bands use percentages, and the report and sheet show the real totals, for example "/120".
- Changing `id`s is fine, but keep an item's `id` when only its wording or points change. That keeps things tidy for anyone comparing old and new versions.
- Good `lookFor` sentences name observable behavior: "Shows a Live Coach Card appearing during an active call", not "Understands coach cards".
- Splitting "explains X" (source `transcript`) from "shows X" (source `screenshots`) scores more reliably than one combined item.
