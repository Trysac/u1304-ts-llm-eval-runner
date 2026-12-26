# Project record: ts-llm-eval-runner

## Objective

Node CLI that runs prompt evals from YAML datasets with deterministic assertions, optional LLM judge, cost and latency per case and an HTML report. It is for teams that change prompts in a repository and need an offline, deterministic eval run with pass rate, cost and latency per case.

## Scope

In scope:

- YAML datasets with cases, variables and assertions: `equals`, `contains`, `regex`, `json-schema`, `max-length` and optional `judge`.
- Recording from a server with the OpenAI chat completions API, and offline replay with a loud failure on a missing fixture.
- Recorded judge verdicts for judge assertions in tests and offline runs.
- `run` for one dataset and `compare` for two prompt versions, with pass rate, cost and latency deltas per case.
- HTML reports and non-zero exit codes when the pass rate falls below the configured threshold.
- A recording provider wrapper for capturing completions outside the CLI.

Out of scope:

- Live model or remote service calls from the test suite.
- Full YAML support: flow style, anchors, aliases and multi-line scalars are not implemented.
- JSON Schema features outside the supported subset `type`, `required`, `properties`, `items` and `integer`.
- A hosted service, database, user accounts or authentication.
- Package-registry upload; publishing is prepared but not performed by this repository.

## Timeline

| Date | Milestone |
|---|---|
| 2026 | Repository created from the factory utility template. |

## Effort metrics

Measured values only. Leave "pending measurement" until a real figure is recorded; never estimate here.

| Metric | Value | Source |
|---|---|---|
| Tokens (input / output) | 1247331 / 626656 | factory ledger |
| Hours (human) | pending measurement | time log |
| Cost (USD) | 2.8922 | factory ledger |

## Factory run u1304 (measured from API usage)

| Date (UTC) | Phase | Model | Batch | Input | Output | Cache write | Cache read | Cost (USD) |
|---|---|---|---|---|---|---|---|---|
| 2026-12-15 | generation | glm-5.3 | yes | 3989 | 0 | 0 | 0 | 0.0056 |
| 2026-12-15 | generation | glm-5.3 | yes | 3989 | 0 | 0 | 0 | 0.0056 |
| 2026-12-15 | generation | glm-5.3 | yes | 3989 | 0 | 0 | 0 | 0.0056 |
| 2026-12-15 | generation | glm-5.3 | yes | 0 | 128000 | 0 | 0 | 0.5632 |
| 2026-12-15 | generation | glm-5.3 | yes | 0 | 128000 | 0 | 0 | 0.5632 |
| 2026-12-15 | generation | glm-5.3 | yes | 0 | 128000 | 0 | 0 | 0.5632 |
| 2026-12-15 | generation | glm-5.3 | yes | 2659 | 128000 | 0 | 1344 | 0.5673 |
| 2026-12-15 | generation | glm-5.3 | yes | 2659 | 88069 | 0 | 1344 | 0.3916 |
| 2026-12-15 | fix-1 | glm-5.3 | no | 67516 | 2154 | 0 | 150080 | 0.1430 |
| 2026-12-15 | audit | deepseek-v4.1-flash-1017 | no | 141398 | 11049 | 0 | 844416 | 0.0607 |
| 2026-12-15 | docs | deepseek-v4.1-flash-1017 | no | 23948 | 13384 | 0 | 0 | 0.0232 |

Total: $2.8922. Prices: huawei line, as measured by its adapter. Providers serve the current version of each model id, so the date tells which version answered; versions, launch stages and price sources per line are in the factory's model register (docs/MODELS.md).

### Run summary

| Field | Value |
|---|---|
| Configuration | config-1 |
| Generation model | glm-5.3 |
| Generation effort | medium |
| Fix rounds | 1 |
| Elapsed (queue to ready) | 308.7 min |

| Round | Gate results |
|---|---|
| 0 | lint+format failed |
| 1 | lint+format ok, types ok, security ok, semgrep ok, tests ok, docs ok, secrets ok, osv ok |
