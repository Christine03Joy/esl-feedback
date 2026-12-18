# ESL Feedback Generator

Personal web app. Class info + notes in, personalized editable feedback out. Download as PDF or Word.

## Files
- `index.html`, `style.css`, `app.js`: the app (plain HTML/CSS/JS, no build step).
- `config.js`: holds the address of your Cloudflare Worker (the AI helper).
- `worker/worker.js`: the AI helper. It keeps the Gemini key secret and holds the writing rules.
- `vendor/`: PDF and Word libraries (saved locally so the app works for years).

## Use it
Open `index.html` in a browser (or the GitHub Pages link). Notes and edits autosave in that browser only.

## One-time setup of the AI helper
1. Get a free Gemini key at aistudio.google.com ("Get API key").
2. At dash.cloudflare.com: Workers & Pages > Create > Worker. Paste in `worker/worker.js`, then Deploy.
3. In the Worker: Settings > Variables and Secrets > add a **Secret** named `GEMINI_API_KEY` with your key.
4. Copy the Worker address (`https://....workers.dev`) into `config.js`.
5. If your site address is not `https://christine03joy.github.io`, add a variable `ALLOWED_ORIGIN` with your site address (no trailing slash).
6. If Gemini retires the model, add a variable `MODEL` with the new model name.

## Rebuilding on a new computer
The whole project is these files. Re-download them from GitHub. The Gemini key and Worker live in your Google and Cloudflare accounts, so nothing else is needed.
