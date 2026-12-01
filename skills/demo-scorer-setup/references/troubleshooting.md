# Troubleshooting

| What they see | Cause | Fix |
|---|---|---|
| "Invalid access code." on the site | Typed code doesn't match `ACCESS_CODE` | Check the script setting. It is case-sensitive, and watch for spaces. |
| "You do not have permission to call UrlFetchApp.fetch" | The script was never authorized to reach outside services | Run **authorize** from the editor and click **Allow**, then **Deploy → Manage deployments → pencil → New version → Deploy**. |
| "Unknown action." | The live deployment is an older version of the script | Make sure the latest code is pasted and saved (search the editor for `transcribe_`), then deploy a **New version** of the existing deployment. |
| "OPENAI_API_KEY is not set in Script properties." | The key is missing or misnamed | Add `OPENAI_API_KEY` exactly, all capitals with underscores. |
| "OpenAI API error 401" | The key is wrong or revoked | Create a new key in OpenAI and update the script setting. |
| "OpenAI API error 429" | Out of quota or rate-limited | Check OpenAI billing and limits for that key. |
| "OpenAI API error 404 … model" | The model name isn't available to that key | Set `OPENAI_MODEL` (scoring) or `OPENAI_TRANSCRIBE_MODEL` to a model their account has. |
| "Exception: Timeout" or "Address unavailable" mid-scoring | OpenAI took longer than Apps Script's ~60 s limit | Retry. If it keeps happening, set a faster `OPENAI_MODEL`. |
| "This site is not connected to its Google Apps Script yet" | `SCRIPT_URL` was not set when the site was built | Add the repository variable, then rerun the **Deploy to GitHub Pages** workflow. |
| A Google sign-in page when opening the Web app URL logged out, or a CORS / "Failed to fetch" error on the site | The deployment is limited to the organization | Edit the deployment: **Who has access: Anyone**, then **New version**. If **Anyone** isn't offered, their IT admin must allow public Apps Script web apps. |
| The pasted link contains `/macros/library/` | That's a library link, not the web app | Use **Deploy → Manage deployments** and copy the **Web app URL** (ends in `/exec`). |
| Actions run fails: "SCRIPT_URL is not set" | Variable missing | Add it, then rerun the workflow. |
| Actions run succeeds but the site is a 404 | Pages source isn't GitHub Actions, or it's still propagating | **Settings → Pages → Source: GitHub Actions**. Wait a couple of minutes. |
| "This browser cannot read that video file" | Unusual codec or container | Re-export as MP4 (H.264), or try Chrome. |
| "No speech was found in the recording" | The video has no audio track or it's muted | Re-record with microphone audio. |
| Talk-track scores are near zero but the learner clearly spoke | Audio was unclear, or vocabulary was misheard | Check the sheet's feedback. Add product terms to `TRANSCRIBE_PROMPT` in the script, and ask learners to use a headset. |
| Sheet columns look shifted after a rubric change | Older rows used the old columns | Add a new empty tab in the first position. The script writes to the first tab and adds the header row when the tab is empty. |
