# Workspace review

> Historical record of the December 2026 local review. Its deployment status and test results describe that review only.

## Live findings

Reviewed the public `tourist` profile on `cf-tracker.spike-python.workers.dev` in Chrome at 1024×640, 390×844 and 1440×900.

- The final rating date extended about 3 px beyond the SVG at 1024 px. Dense milestone labels also overlapped.
- During Solving's entrance animation, one sample showed 831 solved and 621 attempted. The meters already used the final data.
- With the problem-set response delayed by four seconds, Practice showed 800 before switching to 3,400 for the 3,408-rated profile.
- Search click to profile heading varied from 1.36 to 3.51 seconds in two runs. Standing's trajectory heading took approximately 5.4–8.5 seconds in other runs. A separate initial page load reached the first API response at about 29.8 seconds from navigation. That measurement includes page startup and interaction, so it does not establish a 27-second backend request. In the 1.36-second run, the two profile requests took about 150 and 809 ms, rating 165 ms and submissions 447 ms. These are observations from this session, not a cold-start guarantee.

## Local changes

- Anchor the first and last chart labels inside the plot, increase tick spacing, and use markers and tooltips for dense histories.
- Display metric values from one snapshot immediately, with matching precision for the solve rate and its meter. Rating changes also display their actual values immediately.
- Keep the Practice target tied to the profile until a user selects another target. Distinguish loading, failure and empty results.
- Render the profile without waiting for rating or submission history, reuse the selected search result, and show retryable history errors instead of zero statistics.
- Improve status and link contrast, keyboard sorting, scrollable regions and editor exit guidance. Default to subtle motion and honor the operating system's reduced-motion setting.

## Verification

The local browser review uses public tourist data captured from the deployed API and a controlled problem-set response. Chrome checks covered Standing, Solving, Practice, Problems, Contests, Activity, Consistency, Friends, Settings and Solve at desktop and mobile widths. The local Solving snapshot was 3,068/3,175 and 96.6%. The Practice target remained 3,400 while its request was delayed. The desktop sort control worked with Enter, the editor could be exited with Esc then Tab, and reduced motion switched the document to `off`.

The tested routes had no violations in the final automated axe scans of the default light and dark themes. No page-level horizontal overflow appeared at 1024 or 390 px. Account-only screens and live Codeforces submissions were outside this anonymous review.

Run `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run test:run` and `npm.cmd run build` from the checkout to repeat the automated checks. The accessibility unit tests use axe for semantic checks and test link contrast across the available color schemes. Browser scans use axe's WCAG 2 A/AA and 2.1 A/AA rules. Automated scans do not replace a full screen reader review.

The full run passed 412 tests in 50 files. The additional empty-history regression passed in a focused run. The production build passed with a large-chunk warning. Lint passed with existing warnings.

Changes remain local. No deployment or merge was performed. Existing password recovery changes were retained.

## Local adversarial review

Controlled tests cover empty and unrated profiles (including omitted Codeforces rating fields), one-point and dense histories, delayed profile switches, independent history failures and retries, and submission refreshes that complete out of order. Practice keeps an explicit target per handle across navigation and profile switches. Rated contest counts include entries with unknown changes; delta averages use only known changes. The first contest uses the official old rating when available.

The browser fixture in `scripts/review-motion-browser.mjs` serves the built app locally, blocks external HTTPS and rejects API writes. Chrome passed the empty and single-point cases, a 120-point history at 1024 and 390 px (0 px page overflow, 7 and 3 ticks respectively, no ticks outside the plot), keyboard sorting, Practice target restoration, and both manual and OS reduced motion. Manual Off produced `animation-name: none` and `transition-duration: 1e-05s`.

### Warning provenance

An isolated archive of HEAD, using the same installed dependencies, produced the same two Vite chunk warnings. HEAD versus the complete working tree: main **1,244.93 → 1,250.75 kB** (gzip **363.56 → 364.87 kB**); Solve **651.58 → 651.97 kB** (gzip **220.43 → 220.56 kB**). The differences include all existing working tree changes and cannot be attributed solely to this review. The main chunk's largest rendered modules include React DOM, Tailwind Merge, Recharts, Motion DOM and the app; Solve is dominated by CodeMirror and Lezer language parsers. Module lengths are before final minification and are not additive to the reported chunk sizes. Splitting these dependencies is a separate loading tradeoff.

Lint produced the same ten warnings on HEAD and in the working tree: six `only-export-components` warnings in the test setup, keyboard shortcuts and async error boundary, plus four `set-state-in-effect` warnings in `ContestPractice`. No new lint warnings were observed.

The review uses controlled local fixtures, not live account writes. It does not establish live API latency, account behavior, or screen reader usability. No deployment or merge was performed; password recovery work remains in the working tree.

### Final verification

- `npm.cmd run test:run -- --maxWorkers=3 --minWorkers=1`: **432 passed, 52 files**, 602.36 seconds. The repository config runs test files serially. Deliberate failure fixtures emit expected console warnings.
- `npm.cmd run build`: passed, including TypeScript compilation; the two existing oversized chunks remain.
- `npm.cmd run typecheck`: passed.
- `npm.cmd run lint`: passed with the ten existing warnings described above.
- `node scripts/review-motion-browser.mjs`: passed all checks listed above, with no API writes.
