# @trysac/ts-llm-eval-runner

A Node CLI and TypeScript library that runs prompt evaluations from YAML datasets. It validates datasets, substitutes `${name}` variables, evaluates deterministic assertions (`equals`, `contains`, `regex`, `json-schema`, `max-length`) and an optional `judge` assertion, records cost and latency per case, and writes a self-contained HTML report. Provider calls in the CLI are answered only from recorded fixtures; a missing fixture fails with `EVALRUN_FIXTURE_MISSING`.

## Install

```sh
git clone https://github.com/Trysac/u1304-ts-llm-eval-runner.git
cd u1304-ts-llm-eval-runner && npm ci && npm run build
```

Node.js 20+ is required. The package has no runtime dependencies.

## CLI usage

Build the package, then run the built entry point:

```sh
npm run build
node dist/bin.js run dataset.yaml --replay fixtures --report report.html
node dist/bin.js compare a.yaml b.yaml --replay fixtures --report compare.html
```

`--replay <dir>` is required: provider calls use recorded fixtures only. `--report <file>` writes an HTML report. `--threshold <0..1>` overrides the dataset `threshold`. The CLI usage text calls the command `evalrun`, which is the name the `bin` field of `package.json` registers for `dist/bin.js`. Exit code is `0` on success, `1` when the pass rate is below the threshold, and `2` on usage or data errors. For `compare`, the exit code follows version B.

## Programmatic usage

```ts
import { runCli } from '@trysac/ts-llm-eval-runner';

const exitCode = await runCli([
  'run',
  'dataset.yaml',
  '--replay',
  'fixtures',
  '--report',
  'report.html',
]);
```

## Public API

The package exports `runCli`, `defaultCliDeps`, `parseYaml`, `validateDataset`, `validateAssertion`, `substituteVariables`, `evaluateAssertion`, `validateAgainstJsonSchema`, `createReplayProvider`, `createRecordingProvider`, `fixtureKey`, `parseFixtureRecord`, `createJudge`, `buildJudgePrompt`, `parseJudgeVerdict`, `runDataset`, `compareDatasets`, `renderRunReport`, `renderComparisonReport`, `escapeHtml`, and `EvalRunError`, plus the related types and constants.

`RunOptions` accepts `judge?: Judge` and `threshold?: number`. The runner uses the CLI threshold, then the dataset threshold, then `0`. `runDataset` returns per-case results with prompt, output, pass flag, cost, latency and assertion details. `compareDatasets` runs both datasets with the same provider and reports per-case pass, cost and latency deltas matched by case id.

All failures raise `EvalRunError` with a stable `code`: `EVALRUN_YAML`, `EVALRUN_DATASET`, `EVALRUN_ASSERTION`, `EVALRUN_PROMPT`, `EVALRUN_VARIABLE`, `EVALRUN_FIXTURE`, `EVALRUN_FIXTURE_MISSING`, `EVALRUN_JUDGE`, `EVALRUN_IO` and `EVALRUN_USAGE`.

Limits from the code: YAML input 1,000,000 bytes and depth 32; cases 10,000; assertions per case 1,000; case id 200 characters; prompt 100,000 characters; model output 1,000,000 characters; JSON Schema depth 32; fixtures 10,000; provider and judge prompts 100,000 characters; judge replies 100,000 characters. Error details truncate user-controlled fragments to 50 or 200 characters.

## Dataset format

```yaml
threshold: 0.8
variables:
  tone: formal
cases:
  - id: greeting
    prompt: 'Greet ${name} in a ${tone} way.'
    variables:
      name: Ada
    assertions:
      - type: equals
        expected: 'Hello, Ada.'
      - type: contains
        expected: 'Hello'
      - type: regex
        pattern: '^Hello'
      - type: json-schema
        schema:
          type: object
          required:
            - status
      - type: max-length
        value: 500
      - type: judge
        rubric: 'The greeting is polite.'
```

The YAML loader supports block mappings, block sequences, quoted and plain scalars, and comments. Flow style, anchors, aliases and multi-line scalars are not supported. The JSON Schema assertion supports only `type`, `required`, `properties`, `items` and the `integer` type check.

## Recorded fixtures

Each fixture is a JSON file in the `--replay` directory:

```json
{
  "prompt": "Greet Ada in a formal way.",
  "text": "Hello, Ada.",
  "costUsd": 0.0004,
  "latencyMs": 120
}
```

Judge replies are recorded with `"scope": "judge"` and the judge prompt built by `buildJudgePrompt`. Fixture keys are the scope plus the sha256 of the scope and exact prompt joined by a newline; duplicate fixtures are rejected. `--replay` never contacts a remote service.

## Why not a hosted eval platform

Heavy eval platforms are overkill for prompt changes inside a repository. This CLI keeps the dataset, fixtures and reports in the repository and runs offline on recorded responses. The trade-off is that fixtures must be recorded outside the CLI before a run.

## How to verify

```sh
npm install
npm test
```

The Vitest suites are `test/assertions.test.ts`, `test/cli.test.ts` and `test/compare.test.ts`. They use the recorded fixtures under `test/fixtures/` and do not call a live model or a remote service.

## Security

See [docs/SECURITY.md](docs/SECURITY.md) for the threat model, defended and not defended cases, and the limits enforced by the code.

## License

MIT
