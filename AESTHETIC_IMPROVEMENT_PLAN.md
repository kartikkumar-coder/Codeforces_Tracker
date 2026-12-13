# CF Tracker: Practice and Solver Plan

## Product direction

Help individual Codeforces competitors understand where to practice next and work through a problem without leaving the tracker. Keep the existing sci-fi and glass identity, with clearer page hierarchy and consistent states for loading, partial data, and errors.

## Training experience

- Keep profile analytics responsive, show when cached data may be stale, and let users load older submissions in explicit batches.
- Provide a dedicated Practice page with a rating target near the tracked profile, recommendations that favor weaker topics, and an account-synced queue.
- Route recommendations, queued problems, and problem history into the same in-site solver.

## In-site solver

- Fetch standard public Codeforces statements through the backend, sanitize the HTML, and show public sample input/output.
- Provide a CodeMirror editor for C++17, Python 3, and Java 17 with drafts and custom tests saved in the current browser.
- Run samples and custom tests in browser runtimes. Never claim that local results cover Codeforces hidden tests.
- Submit official solutions through a Chrome/Edge companion using the existing Codeforces session. Request the tracker site permission on demand and do not collect Codeforces passwords or cookies.
- Refresh tracked submissions after an official submission so verdicts and queue status update in the app.

## Data and privacy boundaries

- Sync only the practice queue across signed-in devices; keep source drafts and custom tests local to the browser.
- Do not send user source code to the tracker backend or use hidden test data in the local runner.
- Explain browser-runtime limitations and identify when a cached statement is being used as a fallback.

## Acceptance checks

- Users can adjust recommendation difficulty, follow a problem from Practice or Problems to its statement and editor, run public samples/custom cases, and submit through the companion.
- An accepted submission refreshes the profile and marks a matching queued problem solved.
- The application remains usable if statement fetch, extension setup, browser storage, or runtime download fails.
- Frontend/backend checks and the Worker build pass before merging; production deployment and extension installation remain separate release steps.
