# Architecture

## Overview

`@trysac/ts-llm-eval-runner` evaluates prompt versions from YAML datasets, and reports pass rate, cost and latency per case. Answers are recorded once from a live server and replayed offline afterwards.

## Module map

| Path | Responsibility |
|---|---|
| `src/yaml.ts` | Indentation-based YAML subset parser (mappings, sequences, scalars, comments). |
| `src/schema.ts` | Dataset validation, variable substitution. |
| `src/assertions.ts` | equals, contains, regex, json-schema, max-length and judge assertions; minimal JSON Schema subset validator. |
| `src/provider.ts` | Replay and recording providers; sha256 fixture keys. |
| `src/openai.ts` | Live provider for the OpenAI chat completions API; records only the missing answers. |
| `src/judge.ts` | Judge prompt builder, verdict parser, judge factory. |
| `src/runner.ts` | Dataset execution and pass-rate computation. |
| `src/compare.ts` | Two-version comparison with per-case deltas. |
| `src/report.ts` | Escaped HTML reports. |
| `src/cli.ts` | Argument parsing, file IO, exit codes. |
| `src/bin.ts` | Executable entry point (`node dist/bin.js`). |

## Decisions

- **Zero runtime dependencies.** The dependency allow-list for this project is empty, so the YAML loader is a purpose-built subset parser instead of a full YAML library. Supported: block mappings, block sequences, quoted and plain scalars, comments. Unsupported: flow style, anchors, aliases, multi-line scalars, tabs in indentation.
- **Replay-first providers.** A live call happens only with `--record`; fixture keys are the scope plus the sha256 of the scope and exact prompt joined by a newline, so a changed prompt fails loudly with `EVALRUN_FIXTURE_MISSING` instead of silently calling a live model. Tests use replay only.
- **One error type.** All failures raise `EvalRunError` with a stable machine-readable `code`: `EVALRUN_YAML`, `EVALRUN_DATASET`, `EVALRUN_ASSERTION`, `EVALRUN_PROMPT`, `EVALRUN_VARIABLE`, `EVALRUN_FIXTURE`, `EVALRUN_FIXTURE_MISSING`, `EVALRUN_JUDGE`, `EVALRUN_IO` and `EVALRUN_USAGE`.
- **Limits.** YAML input 1,000,000 bytes, YAML depth 32, prompts 100,000 characters, model output 1,000,000 characters, 10,000 cases, 1,000 assertions per case, 10,000 fixtures, JSON Schema depth 32, judge replies 100,000 characters. Error messages never include more than 200 characters of input.
- **CLI entry point.** The `bin` field registers `evalrun` as `dist/bin.js`, which delegates to the exported `runCli` with injectable IO for deterministic tests.
