# Testing

## Tools

- [Vitest](https://vitest.dev/) runs the suites in `test/`.
- The tests import the public modules from `src/` and use TypeScript directly.
- CLI tests inject `CliDeps` instead of touching the real filesystem.

## Commands

```sh
npm test
npx vitest
```

`npm test` runs the suite; `npx vitest` starts watch mode while developing.

## Rules

- Tests are deterministic and offline. Provider answers come from recorded fixtures under `test/fixtures/replay/`; no live model or remote service is called.
- Tests assert observable behavior: return values, thrown `EvalRunError` codes and messages, logged output, and written HTML report content.

## Tiers

The repository contains one local Vitest suite. There is no separate conformance tier in the provided test files.

## Test files

- `test/assertions.test.ts` covers `evaluateAssertion` for `equals`, `contains`, `regex`, `json-schema`, `max-length` and `judge`; a `judge` assertion without a judge throws; judge detail strings truncate to 200 characters plus an ellipsis; outputs above 1,000,000 characters throw; `validateAgainstJsonSchema` covers nested objects and arrays, wrong top-level types, missing required fields and the depth limit.
- `test/openai.test.ts` covers the live provider and `--record` against a server on the same machine: the request it sends, cost, every failure, no key in messages or fixtures, resumed recordings and the replay afterwards.
- `test/cli.test.ts` covers `runCli` with in-memory `CliDeps` over `test/fixtures/dataset.yaml`, `dataset-b.yaml`, `judge.yaml` and recorded replay fixtures: successful run exit code 0, HTML report writing, threshold exit code 1, `--threshold` override, judge datasets, usage and data errors with exit code 2, unknown commands, IO and fixture errors, two-version comparison and delta reports, identical comparison exit code 0, and the `src/bin.ts` entry point when executed as `bin.js`.
- `test/compare.test.ts` covers `compareDatasets` for per-case pass, cost and latency deltas between two prompt versions, and zero deltas when both datasets are identical.

The fixtures used by the tests are `test/fixtures/dataset.yaml`, `test/fixtures/dataset-b.yaml`, `test/fixtures/judge.yaml` and the JSON files in `test/fixtures/replay/`.

## Reports

CLI tests read the generated HTML report from the injected `writeFile` dependency; no external report files are required by the suite.
