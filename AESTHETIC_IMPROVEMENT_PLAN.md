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
- Keep official Codeforces submissions optional through the Chrome/Edge companion; ordinary practice must work without installing it.

## Data and privacy boundaries

- Sync only the practice queue across signed-in devices; keep source drafts and custom tests local to the browser.
- Do not send user source code to the tracker backend or use hidden test data in the local runner. Confirm before sending source through the companion to the user’s signed-in Codeforces session.
- Explain browser-runtime limitations; when the backend cannot fetch a public statement, fall back to the public statement reader.

## Acceptance checks

- Users can adjust recommendation difficulty, follow a problem from Practice or Problems to its statement and editor, and run public samples/custom cases entirely in the website.
- The solver clearly distinguishes local tests from hidden tests and official verdicts; users can opt into official submissions by setting up the companion.
- The application remains usable if statement fetch, browser storage, runtime download, or optional extension setup fails.
- Frontend/backend checks and the Worker build pass before merging; production deployment remains a separate release step.
