# Notifications

Settings includes a read-only example of the weekly summary. Opening it does
not change preferences or send a notification. The example shows the rolling
seven-day window and the 1,000-submission limit. Actual summaries use the
selected handle's activity and link to Practice for the next session.
Opening the preview's Practice link uses a new tab to preserve unsaved settings.

Signed-in accounts can configure a Codeforces handle, contest alerts, rating
changes, streak reminders, weekly summaries, and tracker announcements in
Settings → Notifications. The bell opens the account inbox. Alerts can be
marked read individually or together. Preferences and inboxes sync across
devices through the account database.

Notification requests are bound to the account that opened the settings or
inbox. After switching accounts, refresh an older open tab if it reports that
the account changed. The server rejects stale requests before changing data.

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

Email is disabled until the operator configures a provider. Resend is the default, and Brevo supports individually verified senders. See [password recovery](password-recovery.md#email-configuration) for the shared provider setup and the configuration helper. Applying secrets changes the deployed Worker, so run it only with authorization.

The Worker also needs `NOTIFICATION_PUBLIC_URL` set to the tracker's HTTPS origin in `wrangler.toml`. Update it if the public hostname changes.

Each account must verify its email through the link sent to its account
address and explicitly enable weekly email. Failed deliveries are retried
with backoff up to five attempts. The settings tab exposes a retry action
for failed messages. Turning off weekly email cancels pending deliveries.
No email is sent when the provider is unconfigured.

The delivery job checks current consent again when claiming a message. A send
already handed to the provider cannot be recalled. Changing the Codeforces
handle also cancels pending messages for the previous handle. Scheduled
activity checks discard results if the relevant handle, setting or reminder
time changed while the check was running. Announcements also check the current
opt-in before being added. A failed in-flight delivery stays cancelled if the
user opted out while it was being sent. Provider requests time out after
20 seconds, including in the Worker runtime.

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
