# Local accessibility review

Build with `npm.cmd run build`, then run `python scripts/review-accessibility-browser.py`. The check requires Python Playwright, Chromium and the project's installed `axe-core` dependency. Set `CHROME_PATH` or pass `--chrome` to use an existing Chrome executable. `--dist` and `--axe` can point to alternate local builds and axe files.

The fixture checks the home, pricing, Practice and Solve pages at desktop and mobile widths, using the default light and dark themes with reduced motion. It also opens sign-in, sign-up and password recovery, selects the graph study guide, and checks keyboard movement in the account dialog and code editor. It blocks external requests and rejects API writes. Serious and critical axe violations fail the check. `--report-only` prints findings without failing on those violations.

Automated scans cannot establish complete accessibility. Test with a screen reader, keyboard and zoom on real devices, and review other color schemes, authenticated states, rich problem statements and failure states separately. The main scans use an anonymous session and a short synthetic statement.

The fixture also checks keyboard operation and horizontal reflow with forced
colors at 640 and 320 CSS pixels. The 640-pixel viewport models the layout
space of a 1280-pixel desktop at 200% zoom. A synthetic signed-in session also checks header controls at 320, 390, 420
and 421 pixels. Actual browser zoom and assistive
technology still need manual review.
