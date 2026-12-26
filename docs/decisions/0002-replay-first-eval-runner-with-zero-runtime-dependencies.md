# Replay-first eval runner with zero runtime dependencies

Status: accepted (generated, pending human review)

## Context

The CLI must run prompt evals offline and deterministically: tests never call a live model or a remote service, and every provider answer comes from a recorded fixture that fails loudly when missing. The factory's dependency allow-list for this repository is empty, so no YAML or schema library can be added.

## Decision

Implement a purpose-built block-style YAML subset parser in the TypeScript standard library, key replay fixtures by sha256(scope + "\n" + prompt) so prompt changes surface as EVALRUN_FIXTURE_MISSING instead of silent live calls, and surface every failure through a single EvalRunError with a stable machine-readable code. The CLI is exposed as an exported runCli with injectable IO plus a bin.js entry point, since package.json is factory-owned and cannot gain a bin field.

## Consequences

No js-yaml: only block mappings, block sequences, quoted/plain scalars and comments are supported (no flow style, anchors or multi-line scalars), which is documented as a limitation. All tests run offline against fixtures under test/fixtures/, CI needs no network or model access, and the replay store is capped at 10,000 entries with prompt and output size limits enforced by the library's typed error.

## Update of 2026-12-26

The CLI can now record: `--record` asks a live server for the answers without a fixture. The default stays the same: `--replay` never makes a call, and the tests never reach a live model. `package.json` has the `bin` field.
