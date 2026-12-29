# Practice learning and evidence

Practice suggests a short session with a reason, an estimated duration, and a lesson, independent problem and reflection. Learners can choose any topic and retain their selected difficulty. A lesson-only session remains available when matching problems cannot be loaded. Checklist marks do not create Codeforces verdicts.

Both the default and goal paths consider a prerequisite ready after its foundation milestone or an explicit skip. A skip changes the recommendation path and does not award mastery. Opening a topic checks its problem availability. The full path and goal tools remain available for learners who want to change the suggestion.

Mastery counts distinct rated programming problems per topic. Accepted Codeforces submissions and self-reported records are shown separately. Repeated submissions do not add credit, and one problem may match multiple topics. The latest loaded acceptance is dated when a timestamp exists. Self-reported records have no stored date. Missing, stale or partial history limits the evidence; study marks, recall checks and local lab results do not constitute a judged verdict. These milestones are practice heuristics and have not been validated as measures of independent skill or rating growth.

Implementation, Sorting, Prefix sums, Binary search and Graphs include a partially worked exercise, an independent problem handoff and an optional original coding task scheduled 24 hours later. The Practice transfer queue opens the task without changing the selected topic or difficulty. Learners can reveal staged hints, run examples and additional local checks, and explain their approach before recording a result. Local evidence records elapsed wall time, hints and runs separately from checklist marks and Codeforces verdicts. Written explanations remain in the open view and are not stored or sent. The tasks and their checks are visible in the client code, so results cannot establish independently verified mastery. Subject review and learner studies are still needed before expanding the approach further.

The diagnostic has two additional application questions each for Implementation and Sorting. Repeating it rotates those topics through their three questions using the previous saved answers. Other topics retain one question each. Previous question IDs remain valid. The diagnostic guides suggestions and never awards mastery.

Practice reads a versioned topic catalog in pages, preserving the existing client ranking. It restarts once if the version changes and falls back to the full bank when the endpoint is unavailable, including with older servers. A failed refresh retains cached results and labels them stale. The full bank is requested for secondary tools that need it. Loading all matching pages preserves ranking and coverage, so very broad topics may still require multiple requests. The performance targets in the research report remain unmeasured in real users.

Run `python -m scripts.benchmark_practice_catalog` from the repository root for
a repeatable synthetic comparison of payload sizes and local build/parse time.
The script verifies eligible IDs across all pages. It does not measure browser
rendering, upstream cache behavior or network latency.

After building, run `python -m scripts.benchmark_practice_browser` with Python
Playwright and Chromium to compare the current catalog with a synthetic unpaged
response in the same client. Set `CHROME_PATH` if needed. The script simulates
network delay from compressed bytes, cold and warm server delays, and 4× CPU
throttling at a mobile viewport. It checks that the recommended link is identical
and reports plan availability, time through scripted clicks to the link,
JSON parse time, request counts and bytes. It aborts on a failed journey. These
measurements exclude real upstream services, devices and user behavior.
Add `--history-size 10000` to load a synthetic dense submission history.

## Solve boundaries

The default local comparison treats whitespace as token separators. Exact comparison normalizes Windows and Unix line endings and preserves other whitespace. Failed cases identify the first mismatch. Local results never establish an official verdict. The first runtime download may contact the displayed runtime host. A third-party statement request requires an explicit action and discloses both possible hosts. The original statement link remains available.

The draft download creates a local source file for the selected language. It contains the current editor contents and should be stored privately. The optional companion has its own site permission and removal control. Revoking access does not cancel a submission already sent to Codeforces. Check Codeforces before retrying an uncertain submission.
