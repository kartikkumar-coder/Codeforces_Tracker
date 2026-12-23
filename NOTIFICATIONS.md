# Notifications

Signed-in accounts can configure a Codeforces handle, contest alerts, rating
changes, streak reminders, weekly summaries, and tracker announcements in
Settings → Notifications. The bell opens the account inbox. Alerts can be
marked read individually or together. Preferences and inboxes sync across
devices through the account database.

The Worker runs the notification job every 15 minutes. Native FastAPI runs the
same job on quarter-hour boundaries while the server is running. Reminder
times use UTC. A weekly summary is generated once per ISO week, beginning
Monday at the chosen hour. Streak reminders require an accepted submission
yesterday and no accepted submission today. Codeforces checks use the
existing upstream pacer and cache. In-app alerts are retained for 90 days,
except feature announcements, which are kept to prevent repeat announcements.
Browser alerts are optional, require permission, and run while the tracker is
open.

## Weekly email

Email is disabled until the operator configures Resend. Create a Resend
account, verify a sending domain, and configure these Cloudflare Worker
bindings.

* `RESEND_API_KEY` is a sending-only API key stored as a Worker secret.
* `NOTIFICATION_FROM_EMAIL` is a sender on the verified domain, such as
  `CF Tracker <notifications@example.com>`. Store it as a Worker secret or
  a Wrangler variable.
* `NOTIFICATION_PUBLIC_URL` is the HTTPS origin of the tracker, configured
  in `wrangler.toml`. Update it if the public hostname changes.

For the existing Worker, run the following from the repository root and
enter the values at the prompts.

```powershell
npx.cmd wrangler secret put RESEND_API_KEY
npx.cmd wrangler secret put NOTIFICATION_FROM_EMAIL
```

Each account must verify its email through the link sent to its account
address and explicitly enable weekly email. Failed deliveries are retried
with backoff up to five attempts. The settings tab exposes a retry action
for failed messages. Turning off weekly email cancels pending deliveries.
No email is sent when the provider is unconfigured.

For native development, set the same environment variables in the server
environment. Verification links require a reachable HTTPS public origin.
Use a test sender and recipient when testing actual delivery.

## Deployment and testing

Apply D1 migrations before deploying the Worker. The existing deployment
workflow applies `0005_notifications.sql` automatically. For local testing,
use an isolated Wrangler persistence directory.

```powershell
npx.cmd wrangler d1 migrations apply cf-tracker --local --persist-to <test-directory> --force
npx.cmd wrangler dev --local --test-scheduled --persist-to <test-directory>
```

Invoke the local scheduled handler at
`/cdn-cgi/local/scheduled?format=json`. Save a preference first, then inspect
the inbox. Add new announcement entries to `FEATURES` in
`backend/notification_job.py` using a unique, stable key.
