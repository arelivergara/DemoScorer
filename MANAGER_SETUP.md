# Set up your own Capstone Video Scorer

This gives you your own copy of the scorer: your own website, your own OpenAI API key, and your own Google Sheet of results. It takes about 20 minutes and needs no coding.

> **Prefer a guided setup?** Install the Claude skill [`capstone-scorer-setup.skill`](skills/capstone-scorer-setup.skill): click it, then **Download raw file**, and open it in Claude to save it. Then tell Claude "set up my own capstone scorer". It walks you through every step below, one at a time, and helps you customize the scoring rubric.

**You need:**

- A Google account (your Dialpad account is fine)
- A free GitHub account: [github.com/signup](https://github.com/signup)
- An OpenAI API key (starts with `sk-`)

**How it works:** learners open your website and pick their demo video. Their browser takes screenshots and pulls out the audio; the video file itself is never uploaded. A small script attached to your Google Sheet sends the audio and screenshots to OpenAI, scores the demo against the rubric, adds a row to your sheet, and shows the learner their score.

---

## Part 1: Your Google Sheet and script

### 1. Copy the template sheet

1. Open **[Make a copy of the template sheet](https://docs.google.com/spreadsheets/d/1-P8GEabyb_7Sb5mOWiP2cB6pQrO92f4fuyKFPjUoKLA/copy)**.
2. Click **Make a copy**. Rename it if you like, for example `My Team – Capstone Scores`.

The copy includes the script. Results will appear in this sheet.

### 2. Add your API key and access code

1. In your copied sheet, click **Extensions → Apps Script**.
2. Click the **gear icon (Project Settings)** on the left.
3. Scroll to **Script Properties** and click **Add script property**. Add these two:

   | Property | Value |
   |---|---|
   | `OPENAI_API_KEY` | your OpenAI API key |
   | `ACCESS_CODE` | a code you make up and give to your learners, for example `TeamCapstone2026` |

4. Click **Save script properties**.

### 3. Give the script permission

1. Click the **< > (Editor)** icon on the left.
2. In the toolbar's function dropdown, choose **authorize**, then click **▶ Run**.
3. Click **Review permissions**, choose your account. If you see "Google hasn't verified this app", click **Advanced → Go to … (unsafe)**. This is your own copy of the script. Then click **Allow**.
4. The log at the bottom should say **"OpenAI responded with status 200 (key works)"**. If it says anything else, check your API key.

### 4. Publish the script as a web app

1. Click **Deploy → New deployment**.
2. Click the **gear** next to "Select type" and choose **Web app**.
3. Set **Execute as: Me** and **Who has access: Anyone**.
4. Click **Deploy**, then copy the **Web app URL**. It ends in `/exec`. You'll need it in Part 2.

"Anyone" lets your website reach the script. Only people with your access code can score demos.

---

## Part 2: Your website on GitHub

### 5. Create your copy of the website

1. Sign in to GitHub, then open **[Use this template](https://github.com/arelivergara/DemoScorer/generate)**.
2. **Repository name:** for example `capstone-scorer`.
3. Choose **Public**. Free GitHub accounts only publish websites from public repositories. The code holds no secrets: your key and access code stay in your Google script.
4. Click **Create repository**.

### 6. Connect it to your script

1. In your new repository, click **Settings**.
2. On the left: **Secrets and variables → Actions**, then the **Variables** tab.
3. Click **New repository variable**.
   - **Name:** `SCRIPT_URL`
   - **Value:** the Web app URL from step 4
4. Click **Add variable**.

### 7. Turn on the website

1. Still in **Settings**, click **Pages** on the left.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Click the **Actions** tab at the top of the repository.
4. Click **Deploy to GitHub Pages** on the left, then **Run workflow → Run workflow**.
5. Wait about a minute for a green check mark.

Your site is at **`https://<your-github-username>.github.io/<repository-name>/`**. The link also shows under **Settings → Pages**.

### 8. Test it

Open your site in Chrome, enter your access code, and score a demo video. A new row should appear in your sheet within a few minutes.

---

## Sharing with learners

Send learners:

- your site link
- your access code
- these tips: use Chrome or Edge on a computer, and keep the tab open until scoring finishes

## Changing things later

| To change | Do this |
|---|---|
| Access code | Edit `ACCESS_CODE` in the script's Project Settings. Takes effect right away. |
| OpenAI API key | Edit `OPENAI_API_KEY` the same way. |
| Scoring rubric | Edit the `RUBRIC` block at the top of the script (or ask the Claude skill to do it), paste, then deploy a **New version**. The website and sheet adapt automatically. |
| AI model | Add a property `OPENAI_MODEL` (default `gpt-5.6-terra`) or `OPENAI_TRANSCRIBE_MODEL` (default `gpt-4o-transcribe`). |
| The script's code | After editing, use **Deploy → Manage deployments → pencil icon → Version: New version → Deploy**. This keeps the same link. Don't create a new deployment, which makes a new link. |

## Troubleshooting

| Message | Fix |
|---|---|
| "Invalid access code." | The code typed on the site doesn't match `ACCESS_CODE`. |
| "You do not have permission to call UrlFetchApp.fetch" | Run **authorize** again (step 3), then deploy a new version. |
| "Unknown action." | The live script is an old version. Deploy a **New version** (see above). |
| "This site is not connected to its Google Apps Script yet" | The `SCRIPT_URL` variable is missing (step 6). Add it, then run the workflow again (step 7). |
| The Actions run fails | Open the failed run to read the error. Usually `SCRIPT_URL` is missing or Pages isn't set to **GitHub Actions**. |
| "Who has access: Anyone" isn't offered | Your Google Workspace blocks public scripts. Ask your IT admin. |
