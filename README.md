# Design research

Consumer interview for Herfect daily gummies.

- **[Quick Questions](https://eva-hu168.github.io/design-research/)**: the current round (round 2, `microgreen-1205`): nine short questions and an optional note (the respondent's background, notes from the conversation); answers are saved on submit. Pictures sit two across on a phone, and ⤢ opens one full size.
- **[Results](https://eva-hu168.github.io/design-research/results.html)**: per round, every answer counted per question with shares, "Other" answers, a table of all responses, date filters and a CSV download. Opens with the team passcode; the round buttons switch between round 2 and round 1 (`microgreen-1125`).

## How it works

Plain HTML, CSS and JavaScript, published with GitHub Pages from `main`. Answers go to a Supabase table that the page's publishable key may insert into but not read; the Results page reads them through a database function that checks the passcode. Besides the answers, the database stamps each response with its own submission time and the client address that Supabase's Cloudflare edge forwarded (`cf-connecting-ip`); values the page sends for either are replaced. The address is the one the request came from, so a VPN, proxy or shared network shows its own.

| File | Holds |
|---|---|
| `index.html`, `questions.js` | the questionnaire and its submit |
| `results.html`, `results.js` | the passcode gate, the per-question summary with every note, the table (submission time, IP, answers, note) and the CSV export |
| `config.js` | the Supabase URL and publishable key, `CURRENT` (the round the questionnaire collects) and every round's questions with their options, columns and picture layout |
| `style.css` | both pages |
| `assets/` | the option images |
| `web_crawl/` | the Reddit collection script (`crawl.py`, Arctic Shift archive) and the rules every crawl follows; the collected data is kept on the team's shared drive, not here |

Both rounds share one table; each round's required answers are enforced by a database check. To change a question, edit `config.js`; the answer columns and their allowed values are checked by the database too, so a new option needs the table's check constraints updated as well. A new round gets a new survey id in `config.js`, the insert policy and the round check, and a passcode row.

Preview locally with `python3 -m http.server`, then open `http://localhost:8000`.
