# Contributing to Beecomb Agents

Thank you for your interest in contributing to Beecomb Agents! This document provides guidelines for contributing to the project.

## How to Contribute

### Reporting Bugs

- Open an issue describing the bug, including steps to reproduce
- Include your environment details (OS, VS Code version, Node version)

### Suggesting Features

- Open an issue describing the feature and its use case
- Explain why this feature would be valuable to the project

### Submitting Code

1. Fork the repository
2. Create a feature branch from `develop` (`git switch -c feature/my-feature develop`)
3. Make your changes
4. Test your changes thoroughly
5. Commit with [conventional commits](https://www.conventionalcommits.org/), such as `fix: keep the selected session`
6. Push to your fork and open a pull request against `develop`

### Branches

`feature/<name>` → `develop` → `master`

- `develop` is the default branch. Nobody commits directly to `develop` or `master`.
- `develop` and `master` are locked: they only take pull requests that pass every check and that the owner approves at the end.
- `make integrar` (for the owner) runs the local checks, opens the pull request, waits for GitHub's checks and the approval, and merges.
- `make publicar` opens the pull request from `develop` to `master`, waits for GitHub's checks and the approval, and moves `master` to the same commit as `develop`. `master` is never ahead. Do not merge it from the website, since that adds a commit that `develop` does not have.

### Pull Request Guidelines

- Keep pull requests focused — one feature or fix per PR
- Provide a clear description of what the PR does and why
- Reference any related issues
- Ensure existing functionality is not broken

## Code of Conduct

Be respectful and constructive in all interactions. We are committed to providing a welcoming and inclusive experience for everyone.

## License

By contributing to Beecomb Agents, you agree that your contributions will be licensed under the [Apache License 2.0](LICENSE).
