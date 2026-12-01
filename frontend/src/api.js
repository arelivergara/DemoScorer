// Talks to the Google Apps Script web app (which holds the Anthropic key and writes the sheet).
export const SCRIPT_URL = import.meta.env.VITE_SCRIPT_URL || '';

export async function callScript(action, body) {
  if (!SCRIPT_URL) throw new Error('This site is not connected to its Google Apps Script yet (VITE_SCRIPT_URL is missing).');
  // text/plain avoids a CORS preflight, which Apps Script does not answer.
  const res = await fetch(SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, ...body }),
  });
  if (!res.ok) throw new Error(`Scoring service returned ${res.status}.`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Scoring service error.');
  return data;
}
