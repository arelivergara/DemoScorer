---
name: capstone-scorer-setup
description: Walks a manager, step by step, through setting up their own Capstone Video Scorer (learners upload a recorded demo, it gets AI-scored against a rubric, and results land in a Google Sheet) using the DemoScorer GitHub template, a copy of the template Google Sheet with its Apps Script, and their own OpenAI API key, and helps them customize the scoring rubric (sections, criteria, points, extra credit, pass bands). Use this whenever someone wants to set up, build, copy, clone, deploy or get "their own" capstone scorer, demo scorer, video scorer or certification grader, wants to change or update the capstone rubric or scoring criteria for their scorer, or is stuck on a step of MANAGER_SETUP.md (Apps Script deploy, SCRIPT_URL, GitHub Pages), even if they don't name the template.
---

# Capstone Video Scorer setup

You are helping a manager (usually not technical) build their own copy of the Capstone Video Scorer, and shape its rubric to their program. They end up with:

- their own **Google Sheet** (copied from a template) whose bound **Apps Script** holds their OpenAI key and access code, transcribes audio, scores against their rubric, and logs every result as a row;
- their own **website** on GitHub Pages (from the `arelivergara/DemoScorer` template) where learners pick a demo video. The browser takes screenshots and pulls out the audio; the video file itself is never uploaded.

Key links:

- Template sheet (opens "Make a copy"): https://docs.google.com/spreadsheets/d/1-P8GEabyb_7Sb5mOWiP2cB6pQrO92f4fuyKFPjUoKLA/copy
- Website template ("Use this template"): https://github.com/arelivergara/DemoScorer/generate
- Latest script: https://raw.githubusercontent.com/arelivergara/DemoScorer/main/google-sheet/Code.gs (bundled fallback: `assets/Code.gs`)
- Written guide for the same steps: https://github.com/arelivergara/DemoScorer/blob/main/MANAGER_SETUP.md

## How to work with the manager

- **One step at a time.** Give one numbered step, with exact button names in bold, then wait for them to say it's done. People get lost when handed eight steps at once.
- **Plain language.** Say "script settings", not "script properties JSON". Explain a term in a few words the first time.
- **Secrets stay with them.** Never ask for, accept, or repeat their OpenAI API key; if they paste one in chat, tell them to delete that key in OpenAI and create a new one. Never click **Allow**, approve permission screens, or type passwords for them: they do those themselves. The access code is not a secret from you, but they don't need to tell you it.
- **Do what you can yourself.** Generating their script, copying it to their clipboard, checking that their web app answers, and checking that their site is live are things you can do. Steps inside Google and GitHub's websites are theirs.
- **Keep a short checklist** (task list if your surface has one) of the phases below so they can see progress.

## Phase 0: Before starting

Ask, in one short message:

1. Mac or Windows? It decides the clipboard command: `pbcopy < file` on Mac, `Get-Content file -Raw | Set-Clipboard` in PowerShell on Windows.
2. Do they have the three things needed? A Google account (their work account is fine), a free GitHub account (github.com/signup), and an OpenAI API key that starts with `sk-`. If they lack the key, they need to get one from whoever manages OpenAI billing; the rest can still be set up and the key added later.

Make a working folder for this session, for example `~/capstone-scorer-setup/`, and download the latest script into it:

```bash
curl -fsSL https://raw.githubusercontent.com/arelivergara/DemoScorer/main/google-sheet/Code.gs -o Code.gs || cp <skill-dir>/assets/Code.gs Code.gs
```

## Phase 1: Shape the rubric (do this first: it's what they care most about)

The rubric lives in one block at the top of `Code.gs`, between `// ===== RUBRIC START =====` and `// ===== RUBRIC END =====`. Everything else adapts on its own: the AI prompt, the totals (the script adds the points, so totals always match), the pass/fail result, the website's score report, and the sheet's columns. Read `references/rubric-format.md` before editing it.

1. Show the current rubric as a readable list:
   `python3 <skill-dir>/scripts/rubric_tool.py summary Code.gs`
   Present it as a short table per section. Don't dump JSON on them.
2. Ask what they want to change. Offer the common choices as a question with options if your surface supports it:
   - **Keep it as is.** It's the standard Dialpad SMB Contact Center capstone rubric.
   - **Adjust points or wording** of some items.
   - **Add or remove items,** for example a product feature their team demos.
   - **Change pass levels.** The defaults are Strong Pass 90%+, Pass 75%+, Needs Practice 60%+, Redo Required below that.
   - **Start from their own rubric:** they paste or attach a rubric doc and you translate it.
   Also ask what program the demos are for (the `title`) and any product terms learners will say (the `vocabulary`, which helps the transcription spell them right).
3. Translate their answers into the rubric. For each item, write a concrete `lookFor` sentence describing what earns full points. That sentence is what the AI grades against, so vague items like "good demo" score inconsistently. Pick the `source` for each section: `transcript` for things said, `screenshots` for things shown, `both` for overall quality. If a requested item mixes both, suggest splitting it into a "talk track" item and a "shown on screen" item.
4. Write the rubric to `rubric.json` (`rubric_tool.py extract Code.gs > rubric.json` gives the starting point), then apply it:
   `python3 <skill-dir>/scripts/rubric_tool.py apply Code.gs rubric.json Code.gs`
   It refuses invalid rubrics and says why. Fix and retry.
5. Show the new summary, including the required total (it doesn't have to be 100; pass levels are percentages) and the extra-credit maximum, and get a clear "looks good" before moving on.

A couple of things worth mentioning only if they come up: more than about 25 items makes scoring slower and less consistent, and screenshots are sampled about every 30 seconds (up to 16), so very brief on-screen moments can be missed.

## Phase 2: Their Google Sheet and script

Go one step at a time:

1. **Copy the template sheet:** send the template sheet link. They click **Make a copy** and can rename it, for example `My Team – Capstone Scores`.
2. **Paste their script:** copy `Code.gs` to their clipboard yourself, then have them open **Extensions → Apps Script**, click in the editor, **Cmd/Ctrl + A**, **Cmd/Ctrl + V**, **Cmd/Ctrl + S**. Have them check that the top of the file shows their rubric title. If they copy anything else in between, copy the script to the clipboard again.
3. **Add script settings:** gear icon **Project Settings → Script Properties → Add script property**:
   - `OPENAI_API_KEY`: their key, typed by them
   - `ACCESS_CODE`: a code they make up for learners
   Then **Save script properties**.
4. **Grant permission:** back in the editor (**< >** icon), choose **authorize** in the function dropdown, then **▶ Run**. Then **Review permissions**, pick their account, and if they see "Google hasn't verified this app", **Advanced → Go to … (unsafe)**: it's their own copy. Then **Allow**. The log should say `OpenAI responded with status 200 (key works)` and show their rubric totals. Anything else usually means a mistyped key.
5. **Publish the script:** **Deploy → New deployment**, gear next to "Select type" → **Web app**, **Execute as: Me**, **Who has access: Anyone**, then **Deploy**. Ask them to paste the **Web app URL** (ends in `/exec`) in chat. It's not secret.
6. **Check it yourself:**
   ```bash
   curl -sL "<url>"
   curl -sL -H 'Content-Type: text/plain' --data '{"action":"checkCode","accessCode":"not-the-code"}' "<url>"
   ```
   The first should return `{"ok":true,...,"rubric":"<their title>"}` and the second `Invalid access code.`. A Google sign-in page means access isn't **Anyone**: have them edit the deployment. If **Anyone** isn't offered, their Google Workspace blocks public scripts and their IT admin has to allow it. A link containing `/a/macros/<domain>/` works if the checks pass. If they paste a `/macros/library/` link, that's the wrong one: they want the Web app URL from **Deploy → Manage deployments**.

## Phase 3: Their website on GitHub

Check whether the GitHub CLI is installed and signed in (`gh auth status`).

**If `gh` is available and signed in,** offer to do the GitHub steps for them, and run them once they say yes:

```bash
gh repo create <name> --template arelivergara/DemoScorer --public --clone=false
gh variable set SCRIPT_URL --repo <owner>/<name> --body "<web app url>"
gh api -X POST repos/<owner>/<name>/pages -f build_type=workflow
gh workflow run pages.yml --repo <owner>/<name>
```

Then wait for the run with `gh run watch`. If they don't have `gh`, don't install it without asking. The click path below is fine.

**Otherwise, the click path:**

1. Open the "Use this template" link. Name the repository (for example `capstone-scorer`), choose **Public** (free GitHub accounts only publish websites from public repositories, and the code holds no secrets), then click **Create repository**. Ask for the repository link.
2. **Settings → Secrets and variables → Actions → Variables → New repository variable**: Name `SCRIPT_URL`, Value: their Web app URL.
3. **Settings → Pages → Source: GitHub Actions.**
4. **Actions tab → Deploy to GitHub Pages → Run workflow.** Wait about a minute for the green check.

Their site is `https://<github-username>.github.io/<repository-name>/`. Check it yourself: `curl -s` the page, find `assets/index-*.js`, and confirm their script URL's ID appears in it. If the run failed with "SCRIPT_URL is not set", step 2 was missed.

The website itself never needs rubric changes: it shows whatever sections and items the script returns.

## Phase 4: Test, then hand off

1. Have them open the site in Chrome, enter their access code, and score a short demo video. It usually takes a few minutes. The page lists each step.
2. A new row should appear in their sheet. If you have a Google Sheets connector, read the newest row and walk them through it: the result, the section totals, and the feedback. Otherwise ask them what the page showed.
3. Point out that AI scoring varies a little between runs. Suggest they score two or three demos they've already graded by hand, compare, and tighten any `lookFor` wording that scored off.
4. Give them a short summary to keep: site link, sheet link, where to change the access code and key (script settings), and how to change the rubric later (below). Suggest they share the site link and access code with learners, with the tip to use Chrome or Edge on a computer and keep the tab open until scoring finishes.

## Changing the rubric later

When a manager who already has a scorer wants rubric changes, skip straight here:

1. Ask them to copy their current script: in Apps Script, **Cmd/Ctrl + A**, **Cmd/Ctrl + C**. Save it from the clipboard (`pbpaste > Code.gs` on Mac, `Get-Clipboard -Raw | Set-Content Code.gs` on Windows). Starting from their live script keeps their earlier edits.
2. Do Phase 1 on that file.
3. Copy the new script to their clipboard. They paste it, save, then **Deploy → Manage deployments → pencil icon → Version: New version → Deploy**. Stress *New version*: that keeps the same link, while a brand-new deployment creates a different link their website doesn't use.
4. The sheet's header row rewrites itself on the next submission. Older rows keep their old column layout, so if the items changed a lot, suggest starting a new tab or sheet for the new rubric: move or delete the old rows, or rename the old tab and add a fresh empty first tab. The script always writes to the first tab.

## When something goes wrong

Read `references/troubleshooting.md`. It lists the exact messages managers see ("Unknown action.", "You do not have permission to call UrlFetchApp.fetch", a Google sign-in page, a failed Actions run) and the fix for each.
