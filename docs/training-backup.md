# Local training backup

Open **Practice → Goals, insights and tools → Local training backup**. Download a JSON file, or select a file to preview its contents before choosing **Confirm local merge**. Selecting a file never writes training data.

## Contents and privacy

The file contains review cards, review grades, mistake journal entries and a snapshot of the current daily plan. The plan snapshot can include its target. The account identifier and normalized Codeforces handle are included to match the file to its originating profile. Treat the file as private, especially its journal notes. Files are processed in the browser and are limited to 2 MB.

Learning progress, topic choices, checkpoints, goals, difficulty preferences, draft journal entries, dismissed-card history, credentials and sync settings are excluded. The archived plan is shown as present in the preview and is never applied. The current plan, session length and target remain unchanged, even when the current plan is empty.

## Restore rules

Only a file for the same account and handle is accepted. Guest and signed-in backups cannot be exchanged. A backup is a local JSON file and is not a signed or authenticated document.

The preview counts new cards, journal entries and review grades. Existing local records win when IDs match, including conflicting copies. Locally dismissed cards remain dismissed. Older imported review grades can be skipped at the history limit. If merging would evict any existing local record, the merge is refused.

Finish or cancel an open journal draft and resolve browser storage errors before exporting or restoring. Restore requires training sync to be disabled. It makes no server request. Enabling sync later can upload the merged records through the existing opt-in sync workflow. A change in another tab after the preview requires reviewing the updated preview before confirming again. A failed local write leaves the existing training state intact.

Keep the original file until you have verified the restored records. Browser storage can be cleared by the browser or user.

## Verification

~~~powershell
npm.cmd run test:run -- src/features/practice/__tests__/training-backup.test.ts src/features/practice/__tests__/training-backup-workflow.test.tsx src/features/practice/__tests__/training-sync.test.tsx
npm.cmd run typecheck
npm.cmd run check:architecture
npm.cmd run lint
npm.cmd run build
~~~
