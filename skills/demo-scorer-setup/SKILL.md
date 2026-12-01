---
name: demo-scorer-setup
description: Walks a manager, step by step, through building their own Demo Scorer (the capstone demo video scorer), a copy of the working DemoScorer setup: learners upload a recorded demo, OpenAI transcribes and scores it against a rubric, and results land in a Google Sheet. The manager copies the template Google Sheet with its Apps Script, uses their own OpenAI API key, and publishes their own GitHub Pages site from the DemoScorer template. Along the way it helps them tailor the scoring rubric to their team. Use this whenever someone wants to set up, build, copy, clone, deploy or get "their own" demo scorer, demo video scorer, capstone demo grader or certification demo grader, wants to change the rubric or scoring criteria in their own scorer, or is stuck on a step such as the Apps Script deploy, SCRIPT_URL or GitHub Pages, even if they don't name the template.
---

# Demo Scorer setup

You are helping a manager (usually not technical) build their own copy of the Demo Scorer, a demo video scorer that already works for its owner. Their copy is independent of the owner's: their own Google Sheet and script, their own OpenAI key, their own website. When you finish, they will have:

- a **Google Sheet** copied from the template. Its built-in **Apps Script** keeps their OpenAI key and access code private, transcribes each demo's audio, scores it against the rubric, and adds a row per result;
- a **website** on GitHub Pages, made from the `arelivergara/DemoScorer` template. Learners open it, enter the access code and pick a demo video. Their browser takes screenshots and pulls out the audio; the video file itself is never uploaded.

The owner's script is the template for every build: `assets/Code.gs`, the same as `google-sheet/Code.gs` in the DemoScorer repo. Change only the manager's copy, never the template or the owner's sheet or repo.

Key links:

- Template sheet (opens "Make a copy"): https://docs.google.com/spreadsheets/d/1-P8GEabyb_7Sb5mOWiP2cB6pQrO92f4fuyKFPjUoKLA/copy
- Website template ("Use this template"): https://github.com/arelivergara/DemoScorer/generate
- Written guide with the same steps: https://github.com/arelivergara/DemoScorer/blob/main/MANAGER_SETUP.md

## How to work with the manager

- **One step at a time.** Give one numbered step, with exact button names in bold, then wait until they say it's done or show you what they see. People get lost when handed eight steps at once, and their screenshots tell you where they are.
- **Plain language.** Say "script settings", not "script properties". Explain a term in a few words the first time it comes up.
- **Secrets stay with them.** Never ask for, accept, or repeat their OpenAI API key. If they paste one in chat, tell them to delete that key in OpenAI and make a new one. Never click **Allow**, approve permission screens, or enter passwords for them.
- **Do the parts you can.** Prepare their script, copy it to their clipboard, check that their script answers, and check that their site is live. Clicks inside Google and GitHub are theirs.
- **Keep a short checklist** (a task list, if your surface has one) of the phases below so they can see progress.

## Phase 0: Get ready

Ask in one short message:

1. **Mac or Windows?** This decides the clipboard command: `pbcopy < Code.gs` on Mac; `Get-Content Code.gs -Raw | Set-Clipboard` in PowerShell on Windows.
2. **Do they have the three accounts?**
   - a Google account (their work account is fine)
   - a free GitHub account (github.com/signup)
   - an OpenAI API key that starts with `sk-`

   Without a key, they can still do everything else and add the key later. They get one from whoever manages OpenAI billing.

Make a working folder, for example `~/demo-scorer-setup/`, and put a copy of the template script in it: `cp <skill-dir>/assets/Code.gs Code.gs`.

## Phase 1: Their rubric

The template uses the Dialpad SMB Contact Center capstone rubric:

| Section | Items (points) |
|---|---|
| Talk Track (50) | Opening and SMB context 10, contact center call 6, AI Transcripts 8, AI Live Coach Cards 8, Analytics 6, Live monitoring 6, Whisper/barge/takeover 6 |
| Visual Evidence (40) | Contact center call 7, AI Transcripts 7, AI Live Coach Cards 7, Analytics 6, Live monitoring 7, Whisper/barge/takeover 6 |
| Submission Completeness (10) | Transcript available 5, screenshots analyzed 5 |
| Extra Credit (up to 15) | Live CSAT/sentiment 3, AI Scorecards 3, AI Playbooks 3, Custom Moments 3, Personalized talk track 3 |

Results: Strong Pass 90+, Pass 75–89, Needs Practice 60–74, Redo Required below 60.

Show them this table and ask whether to keep it or change it. Offer choices if your surface supports them: **keep as is**, **change points or pass levels**, **add or remove items**, or **share our own rubric** (they paste it or attach a document).

- **Keeping it:** move on to Phase 2. Their script is the template, unchanged.
- **Changing it:** read `references/customize-rubric.md`, which shows where each piece lives in `Code.gs` and which parts must agree. Make the edits to the copy in the working folder, then run `node <skill-dir>/scripts/check_script.js Code.gs` and fix anything it reports. Show the new rubric as a table, not code, and get a clear yes. If the sheet's columns changed, remember that their copied sheet still has the template's header row; you'll handle that in Phase 2.

Mention, only if relevant: rubric text that says what earns full points scores more consistently. Screenshots are sampled about every 30 seconds (up to 16), so very short on-screen moments can be missed.

## Phase 2: Their Google Sheet and script

One step at a time:

1. **Copy the template sheet.** Send the template sheet link; they click **Make a copy** and can rename it, for example `My Team – Capstone Scores`. If they changed the rubric's columns, have them delete row 1 of their copy, so the script writes the new header row on the first result.
2. **Only if they changed the rubric: paste their script.** Copy their `Code.gs` to the clipboard yourself. Then they open **Extensions → Apps Script**, click in the editor, and press **Cmd/Ctrl + A**, **Cmd/Ctrl + V**, **Cmd/Ctrl + S**. Without rubric changes, skip this: the copy already contains the template script. If they copy anything else before pasting, copy the script to the clipboard again.
3. **Add the script settings.** Click the gear icon, **Project Settings**, scroll to **Script Properties** and click **Add script property** twice:
   - `OPENAI_API_KEY`: their key, typed by them
   - `ACCESS_CODE`: a code they make up for learners

   Then click **Save script properties**.
4. **Give permission.** In the editor (the **< >** icon), choose **authorize** in the function dropdown and click **▶ Run**. Then **Review permissions** and pick their account. If they see "Google hasn't verified this app", click **Advanced**, then **Go to … (unsafe)**: it's their own copy. Then click **Allow**. The log should say `OpenAI responded with status 200 (key works)`. Anything else usually means a mistyped key.
5. **Publish the script.** **Deploy → New deployment**, then the gear next to "Select type" → **Web app**. Set **Execute as: Me** and **Who has access: Anyone**, then click **Deploy**. Ask them to paste the **Web app URL** (ends in `/exec`) here. It isn't secret.
6. **Check it yourself.**
   ```bash
   curl -sL "<url>"
   curl -sL -H 'Content-Type: text/plain' --data '{"action":"checkCode","accessCode":"not-the-code"}' "<url>"
   ```
   The first should return `{"ok":true,"service":"capstone-scorer"}`; the second, `Invalid access code.`. A Google sign-in page instead means access isn't **Anyone**: have them edit the deployment and deploy a **New version**. If **Anyone** isn't offered, their Google Workspace blocks public scripts and their IT admin has to allow it. A `/macros/library/` link is the wrong one: they want the Web app URL from **Deploy → Manage deployments**.

## Phase 3: Their website on GitHub

Check whether the GitHub command-line tool is installed and signed in: `gh auth status`.

**If it is,** offer to do the GitHub steps for them. If they agree:

```bash
gh repo create <name> --template arelivergara/DemoScorer --public --clone=false
gh variable set SCRIPT_URL --repo <owner>/<name> --body "<web app url>"
gh api -X POST repos/<owner>/<name>/pages -f build_type=workflow
gh workflow run pages.yml --repo <owner>/<name>
```

Then wait for the run with `gh run watch`. If they don't have `gh`, don't install it without asking. The click path works fine.

**Click path:**

1. Open the "Use this template" link and name the repository, for example `demo-scorer`. Choose **Public**: free GitHub accounts only publish websites from public repositories, and the code holds no secrets. Click **Create repository**, then ask for the repository link.
2. Go to **Settings → Secrets and variables → Actions → Variables → New repository variable**. Name: `SCRIPT_URL`; value: their Web app URL.
3. Go to **Settings → Pages**. Under **Source**, choose **GitHub Actions**.
4. Open the **Actions** tab, then **Deploy to GitHub Pages → Run workflow**. Wait about a minute for the green check.

Their site is at `https://<github-username>.github.io/<repository-name>/`. Check it yourself: fetch the page, find `assets/index-*.js`, and confirm their script's ID appears in it. A run that failed with "SCRIPT_URL is not set" means step 2 was missed.

The website needs no changes for rubric edits: it lists whatever score items their script returns.

## Phase 4: Test and hand off

1. Have them open their site in Chrome, enter their access code, and score a short demo. It takes a few minutes, and the page shows each step.
2. A new row should appear in their sheet. If you can read Google Sheets through a connector, read the newest row and walk them through it. Otherwise ask what the page showed.
3. AI scoring varies a little between runs. Suggest scoring two or three demos they've already graded by hand and adjusting the rubric wording where it's off.
4. Give them a short summary to keep:
   - their site link and sheet link
   - where to change the access code or key: the script's Project Settings
   - how to change the rubric later (below)

   For learners: send the site link and access code, and ask them to use Chrome or Edge on a computer and keep the tab open until scoring finishes.

## Changing their rubric later

1. Have them copy their current script: in Apps Script, **Cmd/Ctrl + A**, **Cmd/Ctrl + C**. Save it into the working folder: `pbpaste > Code.gs` on Mac, or `Get-Clipboard -Raw | Set-Content Code.gs` on Windows.
2. Edit it as in Phase 1, then run the check script.
3. Copy it to their clipboard. They paste and save, then go to **Deploy → Manage deployments**, click the pencil, set **Version: New version** and click **Deploy**. *New version* keeps the same link; a new deployment creates a link their website doesn't know about.
4. If the columns changed, suggest they rename the current tab (for example "Old rubric"), add a new empty tab, and drag it into the first position. The script writes to the first tab and adds the new header row there.

## When something goes wrong

Read `references/troubleshooting.md`. It covers the exact messages managers see, such as "Unknown action.", "You do not have permission to call UrlFetchApp.fetch", a Google sign-in page, or a failed Actions run, with the fix for each.
