# Phase 15 platform quality

## Loading and recovery

Analytics, account settings, problems, and contest views load when opened. Practice and Solve remain deferred. Each view has a loading status and a recovery action for browser chunk failures. Reloading starts a fresh document because React caches rejected lazy imports. A route change also clears the view boundary. Other rendering errors continue to the application error boundary.

When browser storage is blocked or full, Solve retains draft and custom-test changes in the current tab. Language and problem switches can recover those changes. A warning offers a local save retry, and the browser receives a before-unload warning while changes remain unsaved. Browser support determines whether a confirmation appears. Closing or crashing the tab can still lose unsaved changes.

Run `node scripts/report-bundle-chunks.mjs` to build in memory and inspect large chunks. The entry report includes its complete static JavaScript dependency set, counted once, and a sum of individually gzipped chunks. It excludes dynamic imports, CSS, fonts, images, HTTP overhead and caching. These are build sizes, not measured network latency or browser interaction times.

## Local comparison

The comparison used the same checkout, dependencies and Vite configuration before and after the route split.

| JavaScript | Before | After |
| --- | ---: | ---: |
| Entry chunk | 1,269,644 B | 365,616 B |
| Initial static closure | 1,278,555 B | 511,835 B |
| Initial static closure, gzip | 372,000 B | 155,897 B |
| Solve chunk | 663,238 B | 664,247 B |

The initial static closure shrank by 60.0% uncompressed and 58.1% gzipped. The previous entry warning included Recharts. Its code is now deferred with analytics routes. Solve still exceeds Vite's default 500 kB warning threshold, chiefly because it contains CodeMirror and language parsers. The editor is only fetched on opening Solve. Splitting further could reduce the individual chunk warning while adding requests and increasing the cost of switching languages. No warning threshold was raised.

The baseline was measured on the integrated Phase 14 checkout with the same dependencies and report. The report runs after Vite's bundle processing to include generated preload code. The 11 lint warnings were present at the base revision, in App, ContestPractice, AsyncErrorBoundary, keyboard shortcuts and the test setup. Phase 15 adds no lint warnings.

## Verification and limitations

The focused navigation and recovery tests cover route changes and failed chunk classification. The controlled browser fixture exercises Practice at desktop and mobile sizes with reduced motion and keyboard input. Browser fixtures use local responses and block account writes. Production latency, deployment caches and real network failures still need observation in the target environment. Local draft persistence remains subject to browser storage availability.
