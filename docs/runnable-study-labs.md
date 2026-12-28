# Runnable study labs

Every curriculum topic has a coding challenge in the study guide. The full lab
appears at Advanced. Earlier levels offer it as an optional challenge. Each
challenge gives an input format, output format, constraints and three public
examples. An optional approach hint gives a key idea and target complexity.

Open **Code this lab locally** to edit in C++17, Python 3 or Java 17. The plain
editor works with a keyboard. Syntax highlighting can be loaded on request.
Add up to five custom cases with nonempty input and expected output. Custom
cases stay in the open lesson. Run the examples to compare output tokens, or
stop a long-running program.
Changing code or language stops the current run and clears its results.

Code runs in the existing isolated browser runtime. The first run may download
large third-party toolchains. See [runner isolation](runner-isolation.md) for
network, licensing and timeout details. No Codeforces submission is made.
Passing public examples does not establish correctness or change mastery.

Drafts are stored in this browser separately by profile, topic and language. They are
not included in account sync or training backups. Copy important code to a
trusted location before clearing browser data. A failed write is held in the
current tab for retry. If another tab changes the saved draft, the editor
holds the local version until you choose which version to keep. An unreadable draft is protected from automatic
replacement. Resetting a draft requires confirmation.
Use **Import or export this draft** to download code or preview a text file
before replacing the selected draft. Imports are limited to 256 KiB.
The anonymous workspace without a selected profile can also preview an older
unassigned browser draft. Recovery requires an explicit replacement and leaves
the original untouched. Signed-in profiles never load unassigned drafts automatically.

## Verification

Run the component tests with
`npm.cmd run test:run -- src/features/practice/__tests__/study-lab-workspace.test.tsx`.
Run `npm.cmd run test:study-labs` with GNU C++17 available as `g++` or `CXX`.
The latter compiles the existing C++ reference functions and checks all 60
published fixtures after validating their input contracts. The input validator
also checks structural promises such as trees and valid edge removals. It does
not test arbitrary learner solutions or establish
that the examples cover every possible input.

The reference differential suite also checks wide arithmetic and boundary cases.
With a compatible GNU compiler, set `CF_CHECK_UNDEFINED_BEHAVIOR=1` in the
environment before running `npm run test:study-references` to enable the
undefined-behavior sanitizer.

After building, run `python scripts/review-study-labs-browser.py` with
Playwright and Chromium to exercise the local UI, mocked runtime failures,
cancellation and draft recovery on desktop and mobile.
