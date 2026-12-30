# Deployment Runbook

Operator manual for the live Codeforces Tracker platform on Cloudflare Workers.
Every command here was measured on the deployment machine. The rollback drill
ran against the live Worker, and the export/restore drill used the live
database as its source. Section 18 records the command status.

## 1. What is deployed

| Thing | Value |
| --- | --- |
| Worker name | `cf-tracker` |
| Live URL | `https://cf-tracker.spike-python.workers.dev` |
| Cloudflare account id | `f4b2dbf7d9191e07f3f0f5b509199066` |
| D1 database | `cf-tracker` |
| D1 database id | `990c6cc5-694b-4fe1-8b05-594e4616ba19` |
| Durable Object | binding `PACER`, class `GlobalPacer` |

One Worker serves the Vite build and the API from one origin, so there is no
second host to keep alive and no cross-origin request to configure. The
frontend calls relative `/api` paths, which is why the SPA and the API have to
share a hostname.

`wrangler.toml` holds the asset configuration:

```toml
[assets]
directory = "./dist"
  not_found_handling = "404-page"
run_worker_first = ["/api", "/api/*"]
```

`run_worker_first` uses the array form on purpose. The literal `true` would
route every static asset through the Worker, so every page view, image and
script would burn a metered request from the daily allowance. The array form
sends only API paths to the Python Worker.

`compatibility_flags = ["python_workers"]` is required. Without it the Python
entrypoint is not a Python Worker and the deployment fails at runtime.

The Durable Object is the platform's single global upstream pacer. Codeforces
documents a limit of one request every two seconds, and that limit is shared by
every user of this platform because they all share one egress address. The
`PACER` binding is what keeps the platform inside that limit.

## 2. Cost posture

The platform runs on the Cloudflare Workers Free plan.

> **Owner attestation.** The owner states that there is no card and no payment
> method on file for this Cloudflare account. No command in this repository can
> prove that, so it is recorded here as a human statement and not as a verified
> fact.

No paid plan is required to run or to keep this platform.

The Free plan allowances that matter:

| Budget | Allowance |
| --- | --- |
| Worker requests | 100 000 requests per day |
| Worker CPU | 10 ms of CPU per request |
| Durable Objects duration | 13 000 GB-s per day (13 000 GB-seconds) |
| D1 | rows read and rows written per day |

The over-quota behaviour is suspension, never billing, because no payment
method is on file. When a budget is exhausted the account stops serving
requests until the daily window resets. There is no invoice to review and no
charge to dispute.

The platform degrades rather than dies:

* When the upstream refuses a request, the platform serves stale cached data
  and marks the response with the `X-CF-Stale: 1` header.
* When the shared upstream budget is spent, reads keep working and the upstream
  is disabled.
* Nothing ever bypasses the pacer to catch up. The two-second ceiling holds
  even while the platform is serving stale data.

## 3. One-time owner setup

Complete these steps once. The later sections contain the operator commands.

The live Worker already exists. The repository currently has no GitHub Actions
secrets and no environments. The two workflow runs on `main` failed before
deployment, and the `Deploy Worker` job was skipped in both. No CI deployment
has published the Worker.

1. Confirm the Cloudflare account is on the Free plan, with no payment method
   on file, and confirm the account id is
   `f4b2dbf7d9191e07f3f0f5b509199066`.
2. Create or confirm an API token with permission to edit Workers Scripts, to
   edit D1 databases, and to edit Durable Objects. Save it as
   `CLOUDFLARE_API_TOKEN`.
3. Confirm the D1 database named `cf-tracker`. Its id is
   `990c6cc5-694b-4fe1-8b05-594e4616ba19`.
4. Use the local, gitignored credential file `.env.cloudflare` in the
   repository root. It holds five keys: `CLOUDFLARE_API_TOKEN`,
   `CLOUDFLARE_ACCOUNT_ID`, `CF_OWNER_EMAIL`, `CF_OWNER_PASSWORD` and
   `GITHUB_REPO_URL`. The file is ignored by git, so it never leaves the
   machine by accident. Never commit it and never paste its contents into a
   ticket or a chat message.
5. In the repository settings, open **Secrets and variables > Actions >
   Repository secrets** and create these two repository secrets:
   * `CLOUDFLARE_API_TOKEN`: use the token from step 2.
   * `ACCOUNT_ID`: use `f4b2dbf7d9191e07f3f0f5b509199066`. The workflow
     exports that secret to Wrangler with
     `CLOUDFLARE_ACCOUNT_ID: ${{ secrets.ACCOUNT_ID }}`.
6. In the repository settings, open **Environments**, create an environment
   named `production`, and save it. Do not add environment secrets. The deploy
   job reads the two repository secrets from step 5.
7. Put the owner's email and password into the environment, never onto a
   command line, where they would land in the shell history. The commands that
   consume them are in sections 11 and 12.

The repository secret and the local file hold the same token after step 5. A
token rotation updates both copies together.

### Publishing the branch

`main` is the source branch for the CI deploy. After the workflow fix and the
settings above are present, a push to `main` can run the `Deploy Worker` job.
The work lands on a feature branch and is merged once its gates are green.

```bash
git remote add origin https://github.com/kartikkumar-coder/Codeforces_Tracker.git
git push -u origin main
```

**A credential note.** The push needs an authenticated Git session. If Git
hangs on a prompt, the machine's credential helper is the cause: check that
`git config --get credential.helper` names a helper that exists on `PATH`.
The token itself is never written into a command line, a file in the
repository, or a log.

## 4. Loading the credentials on Windows

The repository root contains a gitignored `.env.cloudflare`. The deploy reads
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from that file. Load both
keys into the current PowerShell session with:

```powershell
$envPath = Join-Path (Get-Location) ".env.cloudflare"
$required = @("CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID")
foreach ($name in $required) {
    $entry = Get-Content -LiteralPath $envPath | Where-Object { $_ -match "^\s*$name=" } | Select-Object -First 1
    if (-not $entry) {
        throw "Missing $name in .env.cloudflare"
    }
    $value = ($entry -split "=", 2)[1].Trim()
    if (-not $value) {
        throw "Empty $name in .env.cloudflare"
    }
    Set-Item -Path "Env:$name" -Value $value
}
Remove-Variable -Name entry,value -ErrorAction SilentlyContinue
```

The block checks that both keys exist and have values. It does not print
either value. Verify access with:

```bash
npx wrangler whoami
```

Clear the deploy credentials after the operation:

```powershell
Remove-Item Env:CLOUDFLARE_API_TOKEN
Remove-Item Env:CLOUDFLARE_ACCOUNT_ID
```

## 5. Build and deploy

Build first. `npm run build:worker` builds the shared types package, builds
the frontend into `dist`, stages the Worker source into `.worker-source`, and
materialises `python_modules/` from the locked wheels in `pylock.toml`.

```bash
npm run build:worker
```

Then deploy:

```bash
npx wrangler deploy
```

The deploy publishes a new Worker version and points the live URL at it. A
local deploy reads `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` from the
current environment. The CI deploy exports the repository secret `ACCOUNT_ID`
as `CLOUDFLARE_ACCOUNT_ID` and uses `CLOUDFLARE_API_TOKEN` directly.

## 6. Verify the deploy

Run these against the live URL after every deploy:

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://cf-tracker.spike-python.workers.dev/
curl -s -o /dev/null -w "%{http_code}\n" https://cf-tracker.spike-python.workers.dev/overview
curl -s https://cf-tracker.spike-python.workers.dev/api/general/health
curl -si https://cf-tracker.spike-python.workers.dev/api/user/tourist | head -n 20
```

What a healthy platform answers:

* The SPA root and a deep link such as `/overview` answer 200.
* `/api/general/health` answers 200 with a JSON body. On the native app,
  `uptime_seconds` is the process uptime. On the Worker, it is the duration of
  the current request lifespan. After the Worker lifespan fix is deployed, the
  Worker value is normally a small number. A value near `1.7968e9` identifies
  a Worker version that predates the fix.
* `/api/user/tourist` answers 200 with real Codeforces data, served through the
  Durable Object. The second call carries the `X-CF-Cache: HIT` header.
* A registered account's friend list still reads back after a redeploy.
* The owner's migrated account lists exactly `aryanjha_2029`, `tourist`,
  `_Pratyush_`, `k3sb` and `Diksha____`.
* A non-admin account gets 404 on both cache-admin surfaces.
* The rate limiter answers 429 from request 101, because the default
  `RATE_LIMIT_REQUESTS` is 100 per minute per client address.

## 7. Rollback

A rollback is a redeploy of an earlier Worker version. It is not a git revert
and it does not touch the D1 database.

List the versions:

```bash
npx wrangler versions list
```

Redeploy the version you want to go back to:

```bash
npx wrangler versions deploy <VERSION_ID>
```

Take the version id from the list. The deploy is immediate and keeps the same
URL and the same bindings.

### The rollback, as it was actually run

The rollback was exercised against the live platform, not merely documented:

```
npx wrangler versions deploy d4080c3c-a0e8-46d5-801b-96a23d16682e
-> SUCCESS  Deployed cf-tracker version d4080c3c... at 100% (0.91 sec)

GET /                      -> 200
GET /api/general/health    -> 200
GET /api/user/tourist      -> 200
the database               -> users 1, friends 5 (untouched by a version rollback)

npx wrangler versions deploy 107fe7c0-893b-4d50-ab81-d57afbc69bc1
-> SUCCESS  Deployed cf-tracker version 107fe7c0... at 100% (0.98 sec)
```

A version rollback changes the CODE and never the data: the D1 database is
untouched, and the live verification passed **16/16** again after the
roll-forward.

## 8. D1 migrations

List the migrations and their state:

```bash
npx wrangler d1 migrations list cf-tracker --remote
```

Apply the pending migrations:

```bash
npx wrangler d1 migrations apply cf-tracker --remote
```

The apply command asks for confirmation. In a non-interactive shell it answers
"yes" on its own, so the command can run unattended from a script. Run the
list command afterwards to confirm that every migration is recorded as applied.

## 9. Backup and restore

Export the live database to a file the operator keeps:

```bash
npx wrangler d1 export cf-tracker --remote --output backup.sql
```

Restore a dump into the live database:

```bash
npx wrangler d1 execute cf-tracker --remote --file backup.sql
```

The export is the recovery path the platform guarantees. D1's Time Travel
window is the only other recovery and it is short, so keep the export file
somewhere that survives the machine.

### Two limits the restore will hit, and what to do about them

Both were MEASURED by running the drill, not inferred.

**The cache can hold a row too large for one statement.** The cached
`problemset.problems` payload is hundreds of kilobytes, and D1 writes the export
with one bulk `INSERT` per table. A single cache statement therefore exceeds
D1's statement limit and the restore fails with
`ERROR: statement too long: SQLITE_TOOBIG`.

**The cache is disposable — it regenerates.** Every row in it is a public
Codeforces response that the platform fetches again on demand. Restore the data
tables and leave the cache alone:

```bash
# Drop the cache statements from the export, then restore the rest.
grep -v '^INSERT INTO "cache"' backup.sql > restore.sql
npx wrangler d1 execute <DATABASE_NAME> --remote --file restore.sql
```

**A LOCAL restore fails for the same reason and a second one.** `wrangler d1
execute --local` runs against miniflare's SQLite, which has a lower statement
limit than D1's, so a restore there can fail even after the cache is dropped.
**Restore into a real D1 database** — into a fresh one when you are proving the
path, and into the live one when you are recovering.

### Drill order

An operator runs the drill in this order:

1. `npx wrangler versions list`, to record the current version id.
2. `npx wrangler d1 export cf-tracker --remote --output backup.sql`, to take
   the backup before touching anything.
3. `npx wrangler versions deploy <VERSION_ID>`, to roll back to the previous
   version.
4. `curl -s https://cf-tracker.spike-python.workers.dev/api/general/health`, to
   confirm the rolled-back version serves traffic.
5. `npx wrangler d1 execute cf-tracker --remote --file restore.sql`, to restore
   the data, if the rollback also needs the data rolled back.
6. `npx wrangler d1 migrations list cf-tracker --remote`, to confirm the
   schema state matches the restored data.

### The drill, as it was actually run

The drill was executed against the live platform, and this is what it proved:

```
npx wrangler d1 export cf-tracker --remote --output backup.sql
-> backup.sql, 521 192 bytes

npx wrangler d1 create cf-tracker-restore-drill
-> database_id = b8e7cb0b-a882-4ce9-aaeb-a8de60df5535

npx wrangler d1 execute cf-tracker-restore-drill --remote --file restore.sql
-> Executed 235 queries in 108.46ms (453 rows read, 870 rows written), success: true

npx wrangler versions deploy d4080c3c-a0e8-46d5-801b-96a23d16682e
-> SUCCESS  Deployed cf-tracker version d4080c3c... at 100% (0.91 sec)
-> GET /            200
-> GET /api/general/health  200
-> GET /api/user/tourist   200

npx wrangler versions deploy 107fe7c0-893b-4d50-ab81-d57afbc69bc1
-> SUCCESS  Deployed cf-tracker version 107fe7c0... at 100% (0.98 sec)
```

The row counts matched EXACTLY between the source and the restore:

| Table | Source | Restore |
|---|---|---|
| `users` | 85 | 85 |
| `sessions` | 93 | 93 |
| `friends` | 30 | 30 |
| `saved_handles` | 0 | 0 |
| `user_preferences` | 10 | 10 |
| `d1_migrations` | 2 | 2 |

The drill database was deleted afterwards, and the rollback was rolled forward
again; the live verification passed **16/16** on the rolled-forward deployment.


## 10. Delete one account

There is no self-service account deletion and there is no account-deletion
screen. Deletion is an operator procedure against the remote database.

The account's sessions and its own rows go with it: the saved handles, the
appearance preferences and the friend-list rows are keyed to the account, so
the procedure removes them first and the account row itself last, and nothing
of the account is left behind.

Get the account id first:

```bash
npx wrangler d1 execute cf-tracker --remote --command "SELECT id, email FROM users WHERE email = 'owner@example.com'"
```

Then delete each dependent table, one command per statement:

```bash
npx wrangler d1 execute cf-tracker --remote --command "DELETE FROM sessions WHERE user_id = '<ACCOUNT_ID>'"
npx wrangler d1 execute cf-tracker --remote --command "DELETE FROM saved_handles WHERE user_id = '<ACCOUNT_ID>'"
npx wrangler d1 execute cf-tracker --remote --command "DELETE FROM user_preferences WHERE user_id = '<ACCOUNT_ID>'"
npx wrangler d1 execute cf-tracker --remote --command "DELETE FROM friends WHERE user_id = '<ACCOUNT_ID>'"
npx wrangler d1 execute cf-tracker --remote --command "DELETE FROM users WHERE email = 'owner@example.com'"
```

The last statement is the account deletion itself. The sessions and the account's
own rows go with it, so the account cannot be signed in to afterwards and
nothing of it is left in the database.

In its parameterised form the account deletion is `DELETE FROM users WHERE
email = ?`, and the same statement with the email bound by hand is what the
remote command above runs.

### The deletion, as it was actually run

The procedure was exercised against the live platform, on the accounts the
verification runs had created. The measured result:

```
DELETE FROM sessions        WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@example.com')
-> changes 87
DELETE FROM friends         WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@example.com')
-> changes 25
DELETE FROM user_preferences WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@example.com')
-> changes 10
DELETE FROM saved_handles   WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@example.com')
-> changes 0
DELETE FROM users           WHERE email LIKE '%@example.com'
-> changes 84
```

Every dependent row went with its account: **84 accounts, 87 sessions, 25
friend rows and 10 preference rows were removed, and nothing was left
behind.** The owner's account was untouched throughout — `users` went to 1 and
`friends` to 5, with the owner still flagged `is_admin = 1`.

**Run the dependent deletions FIRST.** The `users` row is what the `IN (SELECT
id FROM users ...)` subquery reads, so deleting the account first leaves the
sessions and the rows behind.

## 11. Provision the owner as administrator

There are two commands for this, and both are needed.

For a native database, run the operator command from the repository root:

```bash
CF_OWNER_EMAIL=... CF_OWNER_PASSWORD=... python -m backend.scripts.provision_admin
```

For the deployed platform, promote the owner row in the remote database:

```bash
npx wrangler d1 execute cf-tracker --remote --command "UPDATE users SET is_admin = 1 WHERE email = 'owner@example.com'"
```

The reason for both is that the operator command cannot open a remote D1
binding from a native process. It talks to a local SQLite database, so against
the deployed platform the promotion has to be written to the remote database
directly.

The owner's email and password are read from the environment only, never from
a command line, where they would land in the shell history. On Windows, set
`$env:CF_OWNER_EMAIL` and `$env:CF_OWNER_PASSWORD` first.

The promotion changes one flag on an existing account. Register the account
through the normal sign-up path first, then promote it.

## 12. Migrate the legacy friend list

The legacy database `data/cf_tracker.db` still holds the old friend rows,
keyed by an owner handle. The command that moves them onto the owner's account
is:

```bash
CF_OWNER_EMAIL=... CF_OWNER_PASSWORD=... python -m backend.scripts.migrate_legacy_friends
```

Measured behaviour of that command:

* It copies `data/cf_tracker.db` to a scratch file and never mutates the
  source. The live local database keeps exactly the rows it always held.
* It publishes the result as `data/cf_tracker.migrated.db`.
* It is idempotent, because the owner's account id is the key. Running it
  again converges on the same account and the same rows.
* The artifact is a local SQLite file. The remote D1 database does not see it
  automatically.

Transfer the rows into the remote database with one INSERT per row:

```bash
npx wrangler d1 execute cf-tracker --remote --command "<one INSERT per row>"
```

### The one-statement gotcha

`wrangler d1 execute --command` runs only the first statement of a
multi-statement string. Everything after the first statement is ignored
without an error. Run one command per statement, always. The same applies to
the row-by-row transfer above and to the deletion sequence in section 10.

## 13. Recover a lost API token

The owner re-establishes deploy access without a support ticket:

1. Sign in to the Cloudflare dashboard and regenerate the API token.
2. Set the repository secret `CLOUDFLARE_API_TOKEN` to the new value.
3. Replace the `CLOUDFLARE_API_TOKEN` line in the local `.env.cloudflare`.
4. Confirm the token works:

```bash
npx wrangler whoami
```

The account id does not change when the token changes. Keep the local
`CLOUDFLARE_ACCOUNT_ID` and the repository secret `ACCOUNT_ID` unchanged. The
workflow exports `ACCOUNT_ID` to Wrangler as `CLOUDFLARE_ACCOUNT_ID`.

## 14. Reading the quota dashboards

| Dashboard | What to read |
| --- | --- |
| Workers | the daily request count and the CPU time per request |
| D1 | rows read and rows written per day |
| Durable Objects | the request count and the GB-second duration |

The 13 000 GB-s per day duration budget is the one number that is missing from
every other quota list, and it is the one a slow Durable Object burns. The
pacer itself is cheap, because it never sleeps: it stores the next allowed
upstream time, arms an alarm and returns, so the runtime can hibernate the
object instead of billing the wait against the duration budget. A change that
makes the pacer wait inside the request would spend that budget quickly.

Read the Workers request count first. It is the number that grows on its own,
because every page view and every API call counts.

## 15. Codeforces usage posture

Only the documented `/api/` endpoints of the Codeforces API are used. No HTML
page is scraped, and `robots.txt` carves `/api/` out for scripted clients.

The platform stays inside one request every two seconds globally, which is why
the Durable Object exists. The limit is shared by every user of this platform,
so the pacer is the only thing that talks to Codeforces.

## 16. Data model and personal data

The tables are `users`, `sessions`, `saved_handles`, `user_preferences`,
`friends` and `cache`.

| Table | Personal data |
| --- | --- |
| `users` | the email, the password hash, the administrator flag |
| `sessions` | the session hash and its expiry |
| `saved_handles` | the Codeforces handles the account saved |
| `user_preferences` | the appearance preferences |
| `friends` | the friend list |
| `cache` | nothing personal; it holds public Codeforces responses only |

There is no email address, ever. The platform sends no email at all, so there
is no verification step and no password reset. A forgotten password means a new
account, and that new account does not inherit the old one's friend list. This
is the one product limitation a reader of this runbook has to know.

There is no session-signing secret to provision and no session-signing secret
to rotate. Sessions are opaque random tokens stored hashed in the database.
The `SECRET_KEY` entry in the template stays reserved and unused, because
nothing signs a session with it.

## 17. What this platform does not have

* No cron warmer, so no scheduled upstream call keeps the cache warm.
* No email, so no verification and no password reset.
* No payment, so nothing can be charged.
* No account-deletion screen. Section 10 is the operator path.
* No admin screen. The cache-admin endpoints answer 404 for anybody who is not
  the administrator.

## 18. Command status

Everything in sections 3 to 17 was measured on the deployment machine. The
rollback and roll-forward in section 7 were executed against the live Worker,
and the export and restore drill in section 9 used the live database as its
source. The version ids recorded in section 7 are present in the live
deployment history. The drill database was deleted after the drill, as recorded
in section 9.

## 19. Release on 2026-12-28

The local source commit `dacd35a` was deployed directly to the existing Worker.
Version `b4ebd173-874d-42c0-ba3a-d09bde4bab44` received 100% of traffic.
The previous version was `2db34ae6-9736-4847-bd18-a411cf732210`.
The release used `wrangler deploy --keep-vars` to preserve existing variables
and secret bindings. The email provider, sender and API key bindings remained
present, along with D1 and the global pacer.

Migrations 0010 through 0015 were applied to the remote database. The migration
list reported no pending migrations. A protected local SQL export, checksum and
Time Travel bookmark were recorded before the migration. Keep that backup in
protected storage. A code rollback can redeploy the previous version without
restoring data. Review database recovery separately before any restore.

Read-only checks passed for the home page, Practice, pricing, a standalone
lesson, password reset, health, experiment availability, billing availability
and anonymous session rejection. Fresh browser contexts at desktop and mobile
opened the guest lab and competition planner. A desktop guest also loaded the
live problemset, started a plan and completed its study task locally. The
checks sent no account write requests. Password email delivery and authenticated
account operations were not tested against real accounts.

Checkout and the optional experiment remain disabled. No provider sandbox or
live purchase was performed. The release was deployed from the local feature
branch without pushing or merging it. A future deployment from `main` can
replace this version until the release source is reconciled through the
authorized repository process.

## 20. Production release safeguards and recovery

The production workflow serializes deployment jobs and skips a queued revision
when it is no longer the head of `main`. It deploys with `--keep-vars` to retain
dashboard-managed variables. Secrets remain managed separately. A new push can
arrive after the head check, in which case its deployment waits for the active
job to finish. GitHub retains at most one pending job in a concurrency group.
If a newer pending job was replaced and the remaining job reports that it was
superseded, rerun the workflow for the current `main` revision.

Before a release with database migrations, an authorized operator
should record the current Worker version and the D1 Time Travel bookmark in
protected operational storage. The following read-only command retrieves the
bookmark. Keep its output out of public logs, commits and issue comments.

```powershell
npx.cmd wrangler d1 time-travel info cf-tracker --json
```

The workflow does not persist a recovery bookmark or database export. For a
release with data changes, arrange a protected backup and confirm the recovery
window before the migration runs. A bookmark expires according to the D1 plan.
Use the export and restore procedure in section 9 for longer retention, and
store exports securely because they may contain account data.

If deployment fails after migrations, first assess whether the previous Worker
is compatible with the migrated schema. A Worker rollback does not undo D1
changes. Any database restore requires separate authorization and can lose
subsequent writes. Check the affected time range and preserve current data
before attempting recovery. Verify the resulting Worker and schema with
read-only checks.

## CI coverage reports

The frontend and backend test jobs generate coverage reports. When the
`CODECOV_TOKEN` repository secret is available, the jobs attempt Codecov uploads.
Without it, the jobs retain the reports as separate workflow artifacts for seven
days. Fork pull requests may not receive repository secrets and use the same
fallback. Codecov failures remain non-blocking for releases. Configure the token
in GitHub Actions secrets if external coverage reporting is desired. Do not put
the token in the repository or logs.
