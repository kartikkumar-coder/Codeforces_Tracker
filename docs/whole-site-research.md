# CF Tracker whole-site research and improvement review

Research snapshot, 28 December 2026. This extends the [Practice and product research](website-improvement-research.md) to the rest of the workspace. It is a decision and engineering handoff. Recommendations have not been implemented by this review.

## Executive priorities

1. Make the scope and meaning of every metric visible. A user should know which handle, time zone and portion of history a chart represents before acting on it.
2. Connect profile insights and contest history to one useful next action in Practice, with the reason and a way to change the target. Keep browsing useful for guests.
3. Make account, privacy and recovery boundaries understandable in one place. Local files, synced training, viewed public profiles and account records have different lifecycles.
4. Protect trust at the code-to-judge and purchase boundaries. Local sample success, an official submission and paid access are three different outcomes.
5. Establish operational evidence before expanding monetization. Track service health, consented learning outcomes and actual costs. Pricing experiments require a support owner and a working refund process.

The highest-value improvements are clarity and reliable handoffs. A new chart or a new paid feature should have a measurable user job before it adds navigation or maintenance cost.

## Scope and confidence

| Area | Evidence | Confidence and limit |
| --- | --- | --- |
| Application | Read navigation, feature components, models, APIs, services, storage guides and existing tests. | Source observations describe the current checkout. They do not prove how often people encounter a problem. |
| Production | Anonymous read-only smoke against the configured public origin. | Thirteen checks passed on this connection. This does not test authenticated behavior, payments, email delivery or availability over time. |
| Local UI | Production build and existing controlled browser fixtures. | Browser fixtures exercise selected paths and mocked services. Automated accessibility checks cover detectable rules only. |
| External sources | Official Codeforces, W3C, OWASP, Stripe, Cloudflare, Google and web.dev guidance. | These describe platform behavior and practices. They do not demonstrate demand for this product. |
| Business | Existing local billing and support runbooks. | No customer interviews, live payment records, hosting dashboard, search analytics or support staffing data were available. |

No real account writes, submissions, payments, emails, deployments or merges were made. Profile data belongs to the viewed Codeforces handle. Account data belongs to the signed-in tracker account. Browser-local data may survive sign-out on the same device. Treat these as separate identities throughout the product.

## Navigation and coverage register

The route map is defined in [navigation](../src/app/navigation.ts). The app additionally handles reset-password and public topic routes in [App](../src/app/App.tsx).

| Surface | Main job | Main review sections |
| --- | --- | --- |
| Home and search | Find a handle or start learning | Entry and navigation |
| Overview, Solving | Interpret rating and problem history | Profile and solving analytics |
| Consistency, Activity | Understand habits and time | Activity and history |
| Problems | Inspect previously attempted problems | Problem explorer |
| Contests | Review rated contests | Contest history |
| Practice | Learn, train, review and plan | Practice handoffs and the prior research |
| Solve | Read a statement, run code, optionally submit | Solver and companion |
| Friends | Manage saved handles and optional peer study | Friends and sharing |
| Settings | Profile, appearance, notifications, privacy, data | Accounts, appearance, notifications, privacy |
| Pricing, Privacy, Support | Understand the offer and get help | Commerce and support |
| Topics and reset-password | Read public lessons or recover access | Public discovery and account recovery |
| Shared interface and services | Navigate, load, store, operate | Accessibility, reliability and operations |

Priority labels below are proposed. P0 is a trust or launch gate, P1 is a valuable product improvement, and P2 is an experiment after evidence. A proposed risk is identified as such when source inspection alone cannot establish an incident.

## Entry and navigation

**Current behavior.** [Search](../src/features/search/Search.tsx) debounces handle previews by 300 ms, suppresses stale preview results, keeps up to five recent searches in browser storage and supports example handles. [Public landing](../src/features/public/PublicLanding.tsx) explains the learning workflow. The [sidebar](../src/app/components/SciFiHeader.tsx) groups workspace destinations. A viewed profile and an authenticated account are independent.

**P1.** Show two clear starting paths, learning without a handle and viewing a public profile. Explain that searching another handle does not change the signed-in account. Test first-time users on both paths without coaching. Measure time to a useful action and the fraction who choose the wrong identity.

**P1.** Preview requests ignore stale responses in the UI, but the preview request itself is not cancelled by the component. Rapid changes can still generate upstream work. Test an abortable or shared cached lookup against a paced fake service, including submit while a preview is pending. Preserve the committed lookup and avoid disclosing account existence through public search behavior.

**P2.** Offer a recent-profile clear action and clarify its browser-local scope on shared devices. Keep public example handles as examples, without implying endorsement. Check browser back and forward, direct links, keyboard-only operation and signed-out navigation.

## Profile and solving analytics

**Current behavior.** [Statistics](../src/features/analytics/model/stats.ts) counts distinct solved and attempted problems, while language and verdict distributions count submissions. [Overview metrics](../src/features/analytics/model/overviewMetrics.ts) use known rating changes for averages and the metric labeled “Win rate.” Its baseline says how many contests gained rating. [Rating deltas](../src/shared/lib/ratingDeltas.ts) distinguish official, derived and unknown changes. [Tag strength](../src/features/analytics/model/stats.ts#L242) counts distinct problems per tag.

**P1, source finding.** “Win rate” can be read as winning a contest. Rename it to “Rating-gain rate” and expose the known-change denominator. A contest with unknown change must remain unknown. Show a neutral state when the denominator is zero. Compare empty, first-rated, missing-old-rating and mixed known/unknown histories.

**P1.** Explain that solve rate means distinct solved problems divided by distinct attempted problems, whereas language success is accepted submissions divided by submissions. Show counts alongside percentages and the loaded-history scope. A user who resubmits an accepted solution should not appear to have solved another problem.

**P1, source risk.** Several problem keys use the problem’s contest ID and index. Codeforces documents optional fields in its [API objects](https://codeforces.com/apiHelp/objects). Verify how missing IDs and nonstandard problems are represented before joining or deduplicating them. Add fixtures with missing IDs, repeated indices and mixed contests. Where identity cannot be established, mark the record unavailable for distinct counts rather than merging unrelated problems.

For example, two synthetic problems with different problemset names, no contest ID and index A both produce the key “undefined-A” in the current selector. The source allows an absent contest ID in [the shared type](../shared-types/src/index.ts#L61). This demonstrates a possible collision, not its frequency in real profiles. Evaluate the submission-level contest ID or problemset name as a fallback only when it identifies the same problem reliably.

**P2.** Link a weak tag to a suggested lesson only when enough distinct problems support the observation. Show the sample size, note overlapping tags and allow the learner to choose a different topic. The existing user-selected Practice target must survive the handoff. Avoid ranking users by a small or incomplete sample.

## Activity, consistency and history

**Current behavior.** The initial submission fetch is capped at [10,000](../src/shared/api/limits.ts). [App](../src/app/App.tsx#L327) can load older pages of 1,000. [Coverage](../src/features/analytics/components/SubmissionCoverage.tsx) shows the loaded range in UTC and flags possible missing history. [Activity](../src/features/analytics/Heatmap.tsx) labels days in the local time zone. Streaks operate on local calendar days in [statistics](../src/features/analytics/model/stats.ts#L208).

**P1.** Put coverage beside any cumulative total and make the local time zone explicit in activity and streak views. The coverage dates use UTC, so an event near midnight may appear on a different local day. Explain this distinction or offer a consistent local display with the zone named. Test midnight, daylight-saving transitions, leap days and a user changing zones. [Intl date formatting](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat) supports explicit time zones.

**P1.** Preserve loaded history on an older-page failure and make retry obvious. Test a page that is exactly full, an empty final page, duplicated submission IDs and a profile switch during a delayed load. Offset pagination can shift as history changes. The app already deduplicates older pages by submission ID. Verify that gaps and refreshes are explained without silently claiming complete history.

**P2.** Offer a weekly reflection from activity, such as returning to one missed concept. A submission streak can reward volume rather than learning. Keep rest days neutral and let people choose a sustainable goal. Pilot against a simple count-only view and ask whether it helps users return.

## Problem explorer

**Current behavior.** [Explorer](../src/features/problems/components/useProblemsExplorer.ts#L32) groups loaded submissions by problem, calculates accepted-submission rate, filters tags with OR semantics and uses the first grouped submission as the latest verdict. [Problems](../src/features/problems/Problems.tsx) exposes the history explorer. New problem discovery lives in Practice.

**P1, source dependency.** The latest verdict relies on input order. An independently constructed list with an older rejection before a newer acceptance produces the older verdict in the selector. The [Codeforces API](https://codeforces.com/apiHelp/methods) documents decreasing submission IDs, and the app appends deduplicated older pages. The ordinary ordered response is therefore consistent with the selector. Cover out-of-order fixtures and rejudged submissions if future data sources or merges can change that contract.

**P1.** Explain whether selected tags mean any or all, label acceptance rate as a submission rate, and distinguish “latest verdict” from “ever solved.” A problem can have an accepted submission followed by a rejection. Show both states and offer a useful empty state with a clear-filter action.

**P2.** Add saved filter links or a shareable query only after testing demand. Keep private account information out of URLs. Test large loaded histories and keyboard access to filter controls. Consider virtualization only if profiling demonstrates that rendering dominates the delay.

**P1, copy finding.** [Solving](../src/features/analytics/Solving.tsx) calls the explorer the “full solved set,” while the explorer includes attempted problems and history can be capped. Say “loaded attempted problems” and link to coverage controls. The tag chart shows the first 12 tags after sorting by solved count, so it can omit low-solve tags. Explain the selection and offer a complete accessible list before presenting it as a weakness ranking.

## Contest history

**Current behavior.** [Contests](../src/features/contests/Contests.tsx) displays rated history, supports search, phase filtering, sorting and 15-row pages, and provides an explicit no-rated-contests state. Contest metadata and rating changes come from separate sources. [Contest preparation](../src/features/analytics/components/overview/ContestPractice.tsx) and the Practice planner provide learning handoffs.

**P1.** Separate upcoming opportunities from historical rated results in the labels. If contest metadata is unavailable, explain why phase filters cannot be applied. Test an unrated profile, missing metadata and a single result. A chronological rating line should retain the actual time spacing and an accessible text summary.

**P1.** After a contest, offer a small review plan based on unsolved tasks and the user’s own target. Explain why each task was selected and allow dismissal. Do not infer a contest result from a local sample run. Validate against official contest and rating data from the [Codeforces API](https://codeforces.com/apiHelp/methods).

**P2.** For external opportunities, show organizer, deadline source and eligibility checks. The [competition planner](competition-planning.md) supports fixed-offset and date-only deadlines and calendar downloads. An imported calendar event does not update automatically. Test deadline changes, time-zone offsets and duplicate imports. Never promise a prize or eligibility.

## Solve and the Codeforces companion

**Current behavior.** [Solve](../src/features/solve/Solve.tsx) displays the statement, language editor, local drafts, sample and custom tests, and an optional official submission action. [The runner](../src/features/solve/model/solutionRunner.ts) compares whitespace-normalized tokens and reports errors and mismatches. [Statement loading](../src/features/solve/model/statementReader.ts) can contact a public archive and then a reader. [The companion guide](../browser-extension/README.md) describes the optional browser extension and its separate Codeforces session.

**P0.** Keep local results labeled as local. A passed sample cannot establish acceptance on hidden tests, and the browser runtime differs from the official judge. Display the test inputs, expected output, runtime limitations and the official verdict separately. On an uncertain submission, direct the learner to check Codeforces before retrying. Test duplicate clicks, companion absence, a rejected form and a lost confirmation.

**P1.** Let the learner recover drafts and custom cases after switching languages or problems and after a runtime download fails. Make the first runtime download and external statement fallback visible before they occur, with the destination and a direct original-statement link. Check slow/offline loading, cancellation, timeouts and storage failures. The [isolation guide](runner-isolation.md) documents the browser boundary. Review upstream runtime licenses and update procedures before commercial use.

**P1.** Turn a failed sample into a bounded hint and a suggested next experiment. The current comparison ignores whitespace, which is useful for token-based problems and can mask formatting-sensitive tasks. Explain the comparison rule and offer exact-output checking only where appropriate. A worker timeout is a usability limit, not evidence that all untrusted code is safe.

**P2.** Explore a portable draft export for people moving devices. The companion keeps source in browser session storage while processing and sends it to Codeforces after confirmation. Preserve explicit consent, narrow origin permissions and a clear removal path. No real submission was made during this review.

## Practice handoffs and planning

The [Practice research](website-improvement-research.md) covers the curriculum and learning loop in depth. The [growth roadmap](product-growth-roadmap.md) describes checkpoints, labs, review, goals, experiments and optional sync. The [training backup guide](training-backup.md) and [sync recovery guide](practice-sync-recovery.md) explain separate recovery paths.

**P1.** Make a single next action available from profile, contest, problem and solver views. Carry the selected topic and difficulty through navigation and back. Explain whether a recommendation comes from judged history, a manual mark, a recall check or a local lab. Offer “choose my target” and retain that choice across refreshes. The [navigation model](../src/app/navigation.ts) already carries Practice return context, so test all entry points before adding another mechanism.

**P1.** Show the storage boundary at the moment of action. Training backups exclude goals, settings and drafts, while optional sync includes a different set of records. Opportunities and their self-reported prizes have a separate [backup](../src/features/practice/components/OpportunityBackupPanel.tsx). Label every export by what it contains, and show a preview before restore. Test guest-to-account changes, conflicting tabs and interrupted writes.

**P2.** Evaluate the short return session and reminders with consented cohorts. Report completion and a later fresh problem separately from self-reported checklist completion. The [experiment guide](experiments.md) explains the existing voluntary study. A positive result in volunteers cannot establish population-wide learning gains.

## Friends and peer study

**Current behavior.** [Friends](../src/features/account/Friends.tsx) stores a signed-in account’s one-way handle list, with a limit of 50. Friend statistics load on demand with a cooldown. [Peer study](phase-14-peer-study.md) uses a single-use invitation, a chosen friend label and explicitly shared goals. Handle ownership is not verified.

**P0.** Explain that a saved handle does not establish a reciprocal friendship or prove identity. Put the invitation’s seven-day expiry, one-use behavior and private sharing warning beside the copy action. A recipient should preview exactly what is shared before accepting. Test removed friends, revoked codes and account switches with delayed responses.

**P1.** Distinguish “saved for tracking” from “shared with this person.” Give a concise recovery path when an invitation code is lost, expired or already used. Allow users to inspect and revoke the shared goal without exposing journal text, source code or email. The manual goal update can go stale, so show when it was last updated.

**P2.** Test a voluntary study-partner loop with two consenting participants before introducing leaderboards or public profiles. Public competition may discourage beginners and requires stronger identity, moderation and abuse controls.

## Accounts and recovery

**Current behavior.** [Auth controls](../src/features/account/components/AuthDialog.tsx), [reset](../src/features/account/ResetPassword.tsx) and [auth routes](../backend/routes/auth.py) handle account sessions and password recovery. Recovery uses a single-use token in the URL fragment. [Account security](account-security.md), [recovery](password-recovery.md) and [deletion](account-deletion.md) describe operational boundaries. Session cookies are configured with SameSite Lax and a secure setting in [the cookie helper](../backend/routes/auth.py#L381).

**P0.** Preserve generic recovery responses, token expiry and one-use behavior. Verify that a reset link is removed from the address bar after use, that stale sessions cannot continue, and that resend and rate limits remain effective with concurrent requests. Test email-provider failure with a fake provider. Keep token values out of logs, analytics and support tickets. [OWASP recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) and [session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) provide review criteria.

**P0.** Explain the difference between signing out, deleting the tracker account and clearing a viewed profile. Deletion requires reauthentication and has retention exceptions for provider records, logs and backups. Test account isolation, pending payments and local records using disposable fixtures. Never ask a support user for a password or reset token.

**P1.** Put a clear account indicator next to the viewed handle and provide an explicit path back to the signed-in owner’s profile. Test switching accounts in a second tab during a pending read or write. Server-side ownership checks remain authoritative even when the UI has stale state. Review CSRF defenses against the [OWASP guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).

## Settings and privacy

**Current behavior.** [Settings](../src/features/settings/Settings.tsx) contains profile, appearance, notifications, privacy and data sections. The profile JSON export contains the viewed Codeforces profile. Cache clearing removes API responses. The [privacy guide](data-privacy.md) lists local, synced, support, feedback and payment data separately.

**P0, source finding.** “Export” in Settings is a profile download, while training and opportunity backups live in Practice and exclude different records. The existing labels partly explain this, but a person seeking all their data must discover multiple controls. Add a data inventory with each record’s owner, location, export, deletion and retention. Label exports by content and link directly to the correct controls. Test signed-out, signed-in, disabled-sync and deleted-account cases.

**P1.** Distinguish cache clearing from deleting local learning data and from deleting the account’s synced copy. Provide confirmation for destructive actions and explain what survives on the device. A complete account export, if built, needs reauthentication, bounded responses and a documented retention policy.

**P1.** Give settings stable deep links and preserve the selected section on reload and back navigation. The current notification hash is handled explicitly. Check other sections before relying on copied links for support instructions.

## Appearance, keyboard and motion

**Current behavior.** [Appearance Studio](../src/features/appearance/components/AppearanceStudio.tsx) previews theme, color and atmosphere combinations. [Appearance sync](../src/shared/theme/appearanceSync.ts) scopes account preferences and protects edits during a pending pull. [Motion tokens](../src/shared/theme/motion.ts) provide off, subtle and full durations.

**P0.** Keep the workspace usable with keyboard only, browser zoom, reduced motion and forced colors. Verify focus after dialogs, sidebar changes, errors and route transitions. Charts need text equivalents and meaningful labels. Test light and dark schemes at narrow widths and 200% zoom. Automated rules cannot certify [WCAG 2.2](https://www.w3.org/TR/WCAG22/) conformance. Follow [W3C evaluation guidance](https://www.w3.org/WAI/test-evaluate/) with manual assistive-technology checks.

**P1.** Preview the full workspace palette and persist the user’s motion preference without a flash on reload. Compare operating-system reduced motion with explicit app settings, including changes while the page is open. Test a delayed account pull after a local edit and a sign-out during a pending push.

**P2.** Consider a “focus” preset with quieter decoration and a one-click restore. Measure task completion and rendering cost on low-powered devices before adding more animated backgrounds.

## Notifications

**Current behavior.** [Settings](../src/features/notifications/components/NotificationSettings.tsx) offers contest, rating, streak, weekly summary, practice and feature alerts. [The inbox](../src/features/notifications/components/NotificationCenter.tsx) supports reading individually or together and loading older entries. [Notification operations](notifications.md) describe quarter-hour checks, UTC activity reminders, local-time practice reminders and optional verified weekly email.

**P1.** Present the time zone next to each schedule and show the next expected delivery in the user’s local time. Existing activity summaries use UTC while practice reminders use a selected local zone and quiet hours. Test daylight-saving changes, missed scheduled runs, duplicate jobs and changing the handle or consent during a check.

**P1.** Keep inbox, browser alerts and email permissions separate. Browser alerts require permission and an open tracker tab. Explain denied permission, email verification, provider failure and retry limits. Check that opting out cancels pending delivery and clearly states the limitation for messages already handed to a provider.

**P2.** Offer a weekly digest preview and direct links to a useful next action. Evaluate notification fatigue and opt-out rates before expanding frequency. Never infer learning progress from a notification open.

## Public discovery and search indexing

**Current behavior.** [Public topic generation](../scripts/generate-public-topics.mjs) produces standalone lessons, canonical links, a sitemap and robots instructions. The fresh build generated 21 topic pages and 22 sitemap URLs. [Public routes](../src/features/public/topics/PublicTopicSite.tsx) link into the interactive workspace. Unknown application paths fall back to search in [navigation](../src/app/navigation.ts#L104).

**P1, live finding.** Read-only GETs to an invented application route and an invented topic route both returned HTTP 200 with the application shell. The known implementation lesson returned 200 with a canonical link and standalone content. Give unknown routes an explicit not-found experience and a real 404 response. A client-side fallback alone cannot set the initial server response to 404. Check canonical origin consistency when changing hostnames, sitemap reachability and direct links with JavaScript disabled. [Google’s sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview) explains discovery without guaranteeing indexing.

**P1.** Expand public content only when each lesson answers a real learner question with an original explanation, worked example and next step. Review accuracy and accessibility before publishing. [Google’s helpful-content guidance](https://developers.google.com/search/docs/fundamentals/creating-helpful-content) favors people-first content. Measure search impressions and click-through in Search Console if the owner connects it.

**P2.** Test a branded domain only when the owner wants one. A stable worker hostname already serves the site. A domain adds cost and operational work and cannot guarantee traffic. Plan redirects, canonical URLs and recovery-email links together if it changes.

## Pricing, paid reports and earnings

**Current behavior.** [Pricing](../src/features/public/PricingPage.tsx) presents the free path, an account explanation and a fictional report. [The offer](../src/features/billing/ReportOffer.tsx) is availability-gated and requires valid policy links. Existing report access is handled separately from offer availability. The [billing guide](billing-reports.md) describes hosted checkout and the [operations guide](billing-operations.md) explains the retained-record limits. The public smoke check expected billing disabled and passed.

**P0.** Keep checkout disabled until the owner establishes a useful offer, monitored support, refund and dispute handling, published policies and provider eligibility. Verify account-scoped entitlement, signed webhook handling, duplicate and delayed events, refunds, disputes and test/live separation in a provider sandbox. The browser return page alone cannot prove payment. [Stripe fulfillment](https://docs.stripe.com/checkout/fulfillment) and [webhooks](https://docs.stripe.com/webhooks) describe the relevant integration patterns.

**P1.** Let a learner preview the report’s inputs and limitations before checkout. Explain that optional sync must supply supported training history. Show price and policy versions, a clear pending state and a support path for a missing report. Retain access to existing purchases when new offers are unavailable. Test stale price, changed policies, failed fulfillment and account switching.

**P1.** Evaluate a one-time report against the free workflow using observed decisions and repeat use. A report that merely rearranges existing free information may have little incremental value. Compare with a free manual plan, ask users to explain the next action and record willingness to pay separately from actual purchase behavior.

**P0, business evidence gap.** The retained-record report cannot establish settled revenue or profit. Reconcile provider payouts, partial refunds, fees, disputes and taxes against costs and support time. Keep test and live records separate. Use the [scenario estimator](unit-economics.md) with low, central and high assumptions. No verified sales, margin or customer demand were available.

**P2.** Competition prize records are self-reported and organizer eligibility changes. Keep those distinct from the site owner’s report sales. Avoid guaranteed earnings or automatic prize verification claims. If the owner targets India, confirm provider onboarding directly using [Stripe’s current guidance](https://support.stripe.com/questions/stripe-accounts-are-invite-only-in-india). Seek qualified advice on applicable tax and legal obligations.

## Support and feedback

**Current behavior.** [Public support](../src/features/public/SupportPage.tsx) provides guidance and checks whether a public address is configured. [Conversations](../src/features/support/SupportConversations.tsx) give signed-in users their own threads and authorized administrators a queue. Replies generate an in-app notification. [Feedback](../src/features/feedback/FeedbackControl.tsx) is a separate voluntary form with consent and an uncertain-delivery retry identifier.

**P0.** Assign a monitored support owner before selling. The public contact check must show an honest unavailable state when no address is configured. Provide a clear route for signed-out users and payment issues. Keep sensitive text out of analytics, public issue trackers and notification previews. The [support operations guide](support-operations.md) explains administrator access and retention.

**P1.** Show response expectations and status on each thread. The admin queue distinguishes needs-reply from all conversations and uses revisions to detect conflicting replies. Test duplicate submission, a lost response, stale revisions, closure and account switches. A support reply does not send email, so make the in-app delivery boundary clear.

**P1.** Use feedback themes to prioritize work while preserving optional consent. The [feedback guide](product-feedback.md) describes bounded retention, deduplication and abuse limits. A distributed sender can exhaust the global capacity. Monitor rejected requests and backlog without logging message text. Review cleanup lag and provider logs separately.

## Shared interface and performance

**Current behavior.** Routes are lazy loaded in [App](../src/app/App.tsx#L40). The fresh build emitted a 399.15 kB entry and a 365.55 kB chart-tooltip chunk. The [bundle report](../scripts/report-bundle-chunks.mjs) measured the initial static closure at 550,699 bytes and 167,735 gzip bytes across four chunks. It attributes substantial rendered module size to React DOM. The report excludes dynamic imports until requested.

**P1.** Measure route-level time to useful content, interaction latency and layout shifts on a throttled phone and real networks. Separate initial static bytes from the first chart, editor, and runtime download. [Core Web Vitals](https://web.dev/articles/vitals) defines field metrics and explains why lab measurements do not replace real-user data. Preserve route splitting and avoid moving every dependency into the entry to fix one route.

**P1.** Test failed lazy imports, slow Codeforces responses and stale cached responses. Keep the current screen usable where possible and provide retry without losing selections. Profile before splitting the chart tooltip or swapping libraries. Compare identical journeys before and after, including the total bytes actually requested.

**P0.** Ensure landmarks, focus order, dialog dismissal, status messages and control names work across desktop and mobile. Exercise navigation with keyboard and reduced motion. The automated fixture covered selected light and dark screens at 1280 and 390 pixels with zero reported violations in 60 checks. This is a limited automated result, with manual screen-reader and zoom testing still needed.

### Warning provenance

The fresh build succeeded. Its output contained a Vite plugin timing notice, with JavaScript callbacks taking 4.9 seconds of a 17.1-second Vite build. The bundle report found no non-entry chunk at or above its 500,000-byte reporting threshold. A chunk size is not a user-facing latency measurement.

Lint exited successfully with ten warnings. Six were only-export-components warnings in test setup, keyboard shortcuts and the asynchronous error boundary. Four set-state-in-effect warnings were in ContestPractice at lines 61, 113, 185 and 197. The source and lint configuration matched the fetched origin/main tree, so these warnings predate this documentation review. Review the effects for genuine external synchronization before changing them. Separate shared exports from components where practical.

## Backend, reliability and operations

**Current behavior.** [Codeforces access](../backend/services/cf_api.py) uses fresh cache entries and can serve stale data after upstream refusal. [Worker upstream](../backend/services/worker_upstream.py) uses a global Durable Object pacer. [Native pacing](../backend/services/pacing.py) has a process-wide alternative. Codeforces publishes a request-frequency limit in its [API introduction](https://codeforces.com/apiHelp/). The application supports SQLite locally and D1 in the Worker.

**P0.** Monitor cache hit rate, stale responses, upstream errors, pacer queue time and scheduled-job failures. Set alerts for sustained degradation and test cold-cache and quota-exhausted cases with a fake upstream. Show stale timestamps and retry guidance to users. Do not bypass pacing to recover from a backlog. Cloudflare exposes [Worker observability](https://developers.cloudflare.com/workers/observability/) and [D1 metrics](https://developers.cloudflare.com/d1/observability/metrics-analytics/).

**P0.** Test migration and rollback with isolated SQLite and D1 fixtures, including account deletion and ownership checks. Back up and rehearse restoration with a protected copy. D1 has [platform limits](https://developers.cloudflare.com/d1/platform/limits/) and Workers have [runtime limits](https://developers.cloudflare.com/workers/platform/limits/). Check actual plan quotas and usage before capacity promises. Never include user code, tokens or private messages in logs.

**P1.** Establish service objectives for profile load, Practice entry and support delivery. Segment cache hits and misses and measure percentiles. Record the date and device/network context. The previous single live Practice problemset response was about 1.61 MB decoded and 211,485 gzip bytes, taking 5.77 seconds to read on one connection. This is a sample, with no cold-cache or field distribution established. Investigate paging or topic-specific retrieval while preserving target selections and offline behavior.

**P1.** Track cost per active learner with request, database, storage and support time. Cap batch cleanup and monitor the oldest eligible record. The [deployment runbook](deployment.md) covers migrations and rollback. A passing local test cannot validate production bindings, secrets, provider configuration or on-call coverage.

## Data protection and abuse

**Current behavior.** Public profile requests, account sessions, local learning records, optional sync, support messages and anonymous feedback have different ownership and retention. [Privacy](data-privacy.md) describes external statement readers and runtime downloads. Local drafts and backups can contain private code or notes.

**P0.** Maintain an inventory of data flows and retention for each external processor, including hosting logs and backups. Explain third-party contact before loading it where practical. Review account isolation and CSRF controls on every mutation, including account switches and retries. Use the [OWASP CSRF guide](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) as a checklist. Keep sensitive values out of URLs where possible.

**P1.** Review feedback, login, reset, notification and support rate limits under multiple isolates and shared networks. Local in-memory limits can reset or be evicted. Exercise bounded global controls and recovery from false positives with fake traffic. Avoid indefinite retention of identifiers used for abuse prevention.

**P1.** Publish an operator-reviewed privacy notice with actual contact details and retention decisions. The current public explanation is a starting point. Review jurisdiction-specific requirements with a qualified adviser before launch. Test deletion across account records, local storage, provider records and backups, including the documented exceptions.

## Small interface details to verify

| Detail | Why it matters | Proposed check |
| --- | --- | --- |
| Sidebar and shortcuts | A shortcut can conflict with browser or assistive-technology commands. [Keyboard handling](../src/shared/hooks/useKeyboardShortcuts.tsx) ignores editable targets. | Try Tab, Shift+Tab, Escape and the documented shortcuts in forms, dialogs and the mobile menu. Provide a visible route for every shortcut. |
| Browser history | Profile searches, topic links and solver returns carry different state. | Open a deep link in a fresh tab, then back and forward after changing a target. Verify focus and the selected topic survive. |
| Filters | A zero-result view can look like a missing history. | Show active filters and a clear action. Test multiple tags, empty histories, unrated problems and latest versus ever-accepted verdicts. |
| Dates and units | UTC coverage, local activity, fixed-offset deadlines and UTC reminders represent different concepts. | Use midnight and daylight-saving fixtures. Label the zone and distinguish date-only deadlines from exact instants. |
| Status and errors | A spinner can hide whether an action was saved or merely sent. | Test offline, timeout, retry, partial success and a response arriving after a profile switch. Give each status an accessible announcement. |
| Destructive actions | Clearing cache, signing out, deleting a synced copy and deleting an account have different consequences. | Explain what remains before confirmation. Test cancel and retry using disposable accounts and local storage. |
| Small screens | Dense charts and tables can push the primary action below the fold. | At 390 pixels and 200% zoom, check wrapping, horizontal scrolling, touch targets and the equivalent text for charts. |
| Motion | Decorative animation can obscure focus or cause discomfort. | Check operating-system reduced motion and in-app off mode independently. Verify no essential information depends on movement. |
| Empty and unavailable | No activity, unrated, loading and failed requests need different messages. | Use separate fixtures and verify a useful next action for each state. Avoid substituting a zero for an unknown value. |
| External links | Codeforces, providers and organizers own separate experiences. | Name the destination, preserve a return path and check failures without auto-submitting code or opening payments. |

## Recommended delivery sequence

| Order | Work | Evidence and exit condition |
| --- | --- | --- |
| 1 | Correct metric labels, coverage copy, identity boundaries and unknown-route handling. | Controlled empty, sparse, dense and missing-ID fixtures agree with documented definitions. Unknown public URLs return 404. |
| 2 | Improve handoffs from analytics and contests to the learner’s chosen Practice target. | In an observed pilot, users can explain why a task was suggested, change its target and return without losing it. |
| 3 | Consolidate data and recovery guidance, review support ownership and harden notification schedules. | Disposable-account tests cover export scope, deletion exceptions, opt-out, delayed requests and cross-tab changes. |
| 4 | Profile slow routes and upstream queues, then optimize the measured bottleneck. | Compare identical cold and warm journeys, report median and tail latency, bytes and failure rates. Retain rollback and accessible retry paths. |
| 5 | Validate a paid report with a fictional sample, cost scenarios and provider sandbox. | Proceed only with demonstrated incremental value, owner approval, support readiness, reconciled test events and documented launch obligations. |

These are proposed stages, not delivery commitments. Stages 1 and 3 contain trust gates for any release that touches the corresponding flows. The owner should choose scope after reviewing evidence and available operating time.

### Research design

Recruit a small, consented mix of beginners, returning learners and experienced competitors. Ask each to find a next problem, interpret a rating chart, recover from a failed request and explain what a local pass means. Include keyboard and mobile users. Record task success, time, assistance and misunderstandings. Do not collect private source code or handles unless needed and explicitly agreed.

For a later experiment, define the eligible cohort, start event, observation window and primary outcome in advance. Compare the guided path with a simple baseline. Track delayed fresh-problem performance and opt-outs separately from clicks and checklist completions. Report sample sizes and uncertainty. Stop or revise when accessibility, support load or task completion deteriorates.

For commercial validation, ask users to evaluate a fictional report and explain the decision it changes. Record the denominator of invitations and responses. Stated interest does not establish purchases. In a separately approved test, use provider sandbox events and reconcile totals with [Stripe testing](https://docs.stripe.com/testing). No paid launch or revenue estimate follows from this review.

## Verification and remaining gaps

| Check | Result |
| --- | --- |
| Production build | Passed. 21 standalone topic pages and 22 sitemap URLs generated. |
| Frontend targeted tests | 45 files and 362 tests passed, covering analytics, problems, contests, account, notifications, settings, appearance, solve, support, billing, feedback, public, search and navigation. |
| Browser fixtures | Eight scripts passed for accessibility, solve, support, public topics, public entry, billing, opportunities and first-session measurement. Selected desktop and mobile paths used controlled fixtures. |
| Accessibility fixture | 60 selected light/dark desktop/mobile checks reported zero automated rule violations. Manual assistive-technology evaluation remains open. |
| Public smoke | 13 of 13 anonymous GET checks passed. Additional invented app and topic URLs returned 200 with the shell. |
| Lint | Exit 0 with 10 existing warnings, detailed above. No application source changes were made. |
| Backend | 525 passed and 1 skipped in 330.81 seconds. The skipped deployed-Worker parity check requires CF_WORKER_BASE_URL. Native parity ran. |

The backend run emitted 137 warnings. One was a Starlette deprecation for the AnyIO BlockingPortal alias, one was an unrecognized pytest configuration option, and 135 were HTTPX test-client app-shortcut deprecations. Backend code and pytest configuration matched the fetched main tree. These are existing dependency and test configuration warnings in this environment. Review the test-client transport and pytest plugin configuration during dependency maintenance.

The browser tests do not establish real-user satisfaction, production account isolation, email delivery, payment settlement or performance percentiles. No production writes were attempted. Search indexing, actual traffic, retention, learning transfer, conversion, support response times, operating costs and profit remain unmeasured. A complete accessibility audit requires manual testing. Provider licensing, current terms and legal obligations need owner review before commercial use.

### Shared chart accessibility follow-up

The five shared chart types now offer a named, keyboard-operable data table. Tables page through dense series and retain full category labels. Rating history uses elapsed time for strictly ordered valid timestamps and falls back to input order when dates cannot establish an ordering. The table shows UTC dates and identifies unknown or derived rating changes. Controlled browser fixtures check irregular spacing, a 120-point history, keyboard pagination, forced colors and reduced motion at 320 pixels. Screen-reader and browser-zoom evaluation remain manual follow-up work.

An isolated build of parent `07cdda5` produced a 365.60 kB chart chunk, compared with 367.70 kB after this change. The entry and initial static closure remained 405,682 and 561,798 bytes respectively. Both builds reported plugin timings. The same 10 lint warnings occurred at the same locations on the parent revision and this change.
