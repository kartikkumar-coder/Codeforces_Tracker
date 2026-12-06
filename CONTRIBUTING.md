# Contributing to Codeforces Tracker

Thank you for your interest in contributing! This document provides guidelines for contributing to the project.

## Code of Conduct

By participating, you agree to uphold our [Code of Conduct](CODE_OF_CONDUCT.md). Please report unacceptable behavior to the maintainers.

## How to Contribute

### Reporting Bugs

1. Check existing issues first
2. Create a new issue with:
   - Clear title and description
   - Steps to reproduce
   - Expected vs actual behavior
   - Screenshots (if applicable)
   - Environment details (OS, browser, Node/Python versions)

### Suggesting Features

1. Check existing feature requests
2. Create a new issue with:
   - Clear title and description
   - Use case and motivation
   - Proposed solution (if any)
   - Alternatives considered

### Pull Requests

1. Fork the repository
2. Create a feature branch from `develop`
3. Make your changes
4. Ensure all checks pass
5. Submit PR to `develop` branch

## Development Setup

```bash
# Clone your fork
git clone https://github.com/YOUR_USERNAME/cf-tracker.git
cd cf-tracker

# Add upstream remote
git remote add upstream https://github.com/ORIGINAL_OWNER/cf-tracker.git

# Install dependencies
npm install
pip install -r backend/requirements.txt

# Create feature branch
git checkout -b feature/your-feature-name
```

## Coding Standards

### TypeScript/React

- Use TypeScript strict mode
- Functional components with hooks
- Proper prop typing with interfaces
- Use `clsx` + `tailwind-merge` for styling
- Follow React best practices

### Python

- Type hints required
- Follow PEP 8 (enforced by Ruff)
- Use Pydantic for validation
- Async/await for I/O operations
- Proper error handling

### Git

- Conventional commits
- Small, focused commits
- Descriptive commit messages
- Rebase before PR

## Testing Requirements

- All new code must have tests
- Maintain or improve coverage
- Run full test suite before PR

```bash
# Frontend
npm run test:run

# Backend
pytest backend/
```

## Review Process

1. Automated checks must pass
2. At least one maintainer review
3. Address all feedback
4. Squash commits if needed
5. Merge to `develop`

## Release Process

1. Create release branch from `develop`
2. Version bump in `package.json` and `pyproject.toml`
3. Update CHANGELOG.md
4. Create PR to `main`
5. Tag release after merge
6. CI/CD deploys automatically

## Getting Help

- Check existing documentation
- Search issues and discussions
- Ask in Discord/Slack (if available)
- Tag maintainers in issues

## Recognition

Contributors are recognized in:
- README.md contributors section
- Release notes
- Annual contributor highlights

Thank you for contributing! 🎉