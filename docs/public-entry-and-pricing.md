# Public entry and pricing

The home page introduces guided Practice, links to a guest learning session, and retains Codeforces handle lookup. The session illustration describes a possible workflow and does not represent a real account or measured outcome. The public `/pricing` route explains the currently free features and optional account sync. The workspace sidebar also links to pricing.

Practice plans and journals can be stored in the browser. Signed-in users can opt into training sync for supported data. Diagnostic answers and insight preferences remain in the browser. The sign-in action opens the existing account dialog, including its password recovery flow.

## Billing integration

`PricingPage` accepts an optional `offer` React node. The workspace supplies it
only when the billing API confirms an available offer or an existing purchase.
Checkout is disabled by default. The server verifies entitlement and payment
state before returning a report. A redirect alone never grants access. The
free capabilities remain available as described. See the
[billing guide](billing-reports.md) for configuration and launch checks.

## Verification

Run the public page and navigation tests with `npm run test:run -- src/features/public/__tests__/public-pages.test.tsx src/app/__tests__/navigation.test.tsx`. Run `npm run typecheck`, `npm run check:architecture`, `npm run lint` and `npm run build` for the full frontend checks.

After building, run `python scripts/review-public-browser.py` with Python Playwright and Chrome or Chromium installed. Set `CHROME_PATH` or pass `--chrome` to select the executable. The browser fixture serves the local build, blocks external requests and API writes, and checks desktop, mobile, keyboard navigation, password recovery access and reduced-motion settings.
