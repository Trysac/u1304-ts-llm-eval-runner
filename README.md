# @trysac/ts-llm-eval-runner

A Node CLI and TypeScript library that runs prompt evaluations from YAML datasets. It validates datasets, substitutes `${name}` variables, evaluates deterministic assertions (`equals`, `contains`, `regex`, `json-schema`, `max-length`) and an optional `judge` assertion, records cost and latency per case, and writes a self-contained HTML report. It records the answers of any server that speaks the OpenAI chat completions API, hosted or local, and replays them offline afterwards, so a test run needs no key and costs nothing.

## Install

```sh
git clone https://github.com/Trysac/u1304-ts-llm-eval-runner.git
cd u1304-ts-llm-eval-runner && npm ci && npm run build
```

Node.js 22+ is required. The package has no runtime dependencies.

## CLI usage

Record the answers of a model once, then replay them as often as needed:

```sh
npm run build
EVALRUN_BASE_URL=http://localhost:11434/v1 node dist/bin.js run dataset.yaml --record fixtures --model llama3.2
node dist/bin.js run dataset.yaml --replay fixtures --report report.html
node dist/bin.js compare a.yaml b.yaml --replay fixtures --report compare.html
```

`--record <dir>` asks the server for the prompts that have no fixture yet and saves each answer as it arrives, so an interrupted recording continues where it stopped. To ask again, delete the fixture. `EVALRUN_BASE_URL` is the address up to the version (for a hosted service, for example, `https://api.openai.com/v1`) and `EVALRUN_API_KEY` its key, when it needs one. `--input-price` and `--output-price` are the USD per million tokens of the model; without them the cost is recorded as 0. Each prompt gets one attempt, with the default sampling of the server.

`--replay <dir>` never contacts a server: a prompt without a fixture fails with `EVALRUN_FIXTURE_MISSING`. `--report <file>` writes an HTML report. `--threshold <0..1>` overrides the dataset `threshold`. The CLI usage text calls the command `evalrun`, which is the name the `bin` field of `package.json` registers for `dist/bin.js`. Exit code is `0` on success, `1` when the pass rate is below the threshold, and `2` on usage or data errors. For `compare`, the exit code follows version B.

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

The package exports `runCli`, `defaultCliDeps`, `parseYaml`, `validateDataset`, `validateAssertion`, `substituteVariables`, `evaluateAssertion`, `validateAgainstJsonSchema`, `createReplayProvider`, `createRecordingProvider`, `createOpenAiProvider`, `createFillingProvider`, `fixtureKey`, `parseFixtureRecord`, `createJudge`, `buildJudgePrompt`, `parseJudgeVerdict`, `runDataset`, `compareDatasets`, `renderRunReport`, `renderComparisonReport`, `escapeHtml`, and `EvalRunError`, plus the related types and constants.

`RunOptions` accepts `judge?: Judge` and `threshold?: number`. The runner uses the CLI threshold, then the dataset threshold, then `0`. `runDataset` returns per-case results with prompt, output, pass flag, cost, latency and assertion details. `compareDatasets` runs both datasets with the same provider and reports per-case pass, cost and latency deltas matched by case id.

All failures raise `EvalRunError` with a stable `code`: `EVALRUN_YAML`, `EVALRUN_DATASET`, `EVALRUN_ASSERTION`, `EVALRUN_PROMPT`, `EVALRUN_VARIABLE`, `EVALRUN_FIXTURE`, `EVALRUN_FIXTURE_MISSING`, `EVALRUN_PROVIDER`, `EVALRUN_JUDGE`, `EVALRUN_IO` and `EVALRUN_USAGE`.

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

`--record` writes one JSON file per prompt; they can also be written by hand:

```json
{
  "prompt": "Greet Ada in a formal way.",
  "text": "Hello, Ada.",
  "costUsd": 0.0004,
  "latencyMs": 120
}
```

Judge replies are recorded with `"scope": "judge"` and the judge prompt built by `buildJudgePrompt`. Fixture keys are the scope plus the sha256 of the scope and exact prompt joined by a newline; duplicate fixtures are rejected.

## Why not a hosted eval platform

Heavy eval platforms are overkill for prompt changes inside a repository. This CLI keeps the dataset, fixtures and reports in the repository and runs offline on recorded responses. The trade-off is that a changed prompt must be recorded again.

## How to verify

```sh
npm install
npm test
```

The Vitest suites are `test/assertions.test.ts`, `test/cli.test.ts`, `test/compare.test.ts` and `test/openai.test.ts`, among others. They use the recorded fixtures under `test/fixtures/` and a server on the same machine that gives a recorded reply; they do not call a live model. The recording mode has not been measured against a hosted service.

## Security

See [docs/SECURITY.md](docs/SECURITY.md) for the threat model, defended and not defended cases, and the limits enforced by the code.

## License

MIT
