# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). Entries are derived from Conventional Commits.

## [Unreleased]

### Added

- `--record` asks a server with the OpenAI chat completions API for the missing answers and saves them as fixtures; `createOpenAiProvider` and `createFillingProvider` do the same from code.
- Added the `evalrun` CLI: YAML eval datasets with equals/contains/regex/json-schema/max-length assertions, an optional LLM judge, replay-only provider fixtures, pass-rate thresholds with non-zero exit codes, `compare` mode with per-case deltas and HTML reports.
- Initial project structure from the factory utility template.
