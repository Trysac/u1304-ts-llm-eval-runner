/**
 * Public entry point of `@trysac/ts-llm-eval-runner`.
 *
 * Exports the YAML loader, dataset validation, the assertion engine, the
 * replay, recording and live providers, the LLM judge, the runner, the comparison and
 * report helpers and the CLI driver.
 */

export type { AssertionResult, JsonSchema } from "./assertions.js";
export {
  evaluateAssertion,
  MAX_OUTPUT_LENGTH,
  MAX_SCHEMA_DEPTH,
  validateAgainstJsonSchema,
} from "./assertions.js";
export type { CliDeps } from "./cli.js";
export { defaultCliDeps, runCli } from "./cli.js";
export type { CaseComparison, ComparisonResult } from "./compare.js";
export { compareDatasets } from "./compare.js";
export { EvalRunError } from "./errors.js";
export type { Judge, JudgeVerdict } from "./judge.js";
export { buildJudgePrompt, createJudge, MAX_VERDICT_LENGTH, parseJudgeVerdict } from "./judge.js";
export type { OpenAiOptions } from "./openai.js";
export {
  createFillingProvider,
  createOpenAiProvider,
  DEFAULT_TIMEOUT_MS,
  MAX_REPLY_BYTES,
} from "./openai.js";
export type {
  Completion,
  FixtureRecord,
  FixtureScope,
  Provider,
} from "./provider.js";
export {
  COMPLETION_SCOPE,
  createRecordingProvider,
  createReplayProvider,
  fixtureKey,
  JUDGE_SCOPE,
  MAX_FIXTURES,
  MAX_PROMPT_LENGTH as MAX_PROVIDER_PROMPT_LENGTH,
  parseFixtureRecord,
} from "./provider.js";
export {
  escapeHtml,
  renderComparisonReport,
  renderRunReport,
} from "./report.js";
export type { CaseResult, RunOptions, RunResult } from "./runner.js";
export { runDataset } from "./runner.js";
export type {
  AssertionSpec,
  AssertionType,
  Dataset,
  DatasetCase,
  VariableValue,
} from "./schema.js";
export {
  ASSERTION_TYPES,
  MAX_ASSERTIONS_PER_CASE,
  MAX_CASES,
  MAX_ID_LENGTH,
  MAX_PROMPT_LENGTH,
  substituteVariables,
  validateAssertion,
  validateDataset,
} from "./schema.js";
export { parseYaml } from "./yaml.js";
