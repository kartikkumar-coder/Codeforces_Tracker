# Contributing

Thanks for helping improve CF Tracker. Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Report a problem

Search [existing issues](https://github.com/kartikkumar-coder/Codeforces_Tracker/issues) first. Include the steps to reproduce, expected and actual behavior, and your browser or environment. Remove passwords, API keys, session cookies and private account information from screenshots and logs.

For security vulnerabilities, follow [SECURITY.md](SECURITY.md).

## Propose an improvement

Open an issue describing the use case and the change you have in mind. Small, focused pull requests are easier to review.

## Set up and verify

Follow the [local setup guide](README.md#run-locally), then create a branch from `main`:

```bash
git switch main
git pull --ff-only
git switch -c my-focused-change
```

Run the checks relevant to your change. The full set is:

```bash
npm run lint
npm run typecheck
npm run test:run
npm run test:study-references
python -m pytest backend/ -q
npm run build
```

The study reference tests need a GNU C++17 compiler. Install Python test dependencies with `python -m pip install pytest pytest-asyncio httpx` if needed. See the [developer documentation](docs/development.md) for more detail.

## Submit a pull request

1. Push your branch to your fork or the repository if you have access.
2. Open a pull request against `main` and describe the change and verification performed.
3. Add regression tests for behavior changes and screenshots for visual changes when useful.
4. Address review feedback and keep secrets and local databases out of commits.
