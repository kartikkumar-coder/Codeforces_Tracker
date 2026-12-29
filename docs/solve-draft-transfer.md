# Solve draft transfers

In Solve, choose a language and select **Download draft bundle** to save its
source, output comparison setting and the problem's custom tests as JSON.
**Download draft** still exports only the source file. Bundles can contain
private code and test data. Keep them somewhere appropriate and share them only
when intended.

On the destination device, open the same problem and select **Import draft
bundle**. Review the language, source and tests before applying. Import replaces
the saved source for the bundle's language and changes the comparison setting.
It appends distinct custom tests and preserves existing tests. Cancel and
download the existing language's draft first if its source needs to be kept.

Bundles are limited to 1 MB and 100 custom tests. Unsupported versions,
malformed files and mismatched problems are rejected. Import does not run code,
submit to Codeforces or write to an account. Browser storage failures use the
existing local retry and recovery controls. These files are separate from
training backups and optional account sync.
