import type { AssertionResult } from "./assertions.js";
import { evaluateAssertion } from "./assertions.js";
import type { Judge } from "./judge.js";
import type { Provider } from "./provider.js";
import type { Dataset } from "./schema.js";
import { substituteVariables } from "./schema.js";

export interface CaseResult {
  id: string;
  prompt: string;
  output: string;
  pass: boolean;
  costUsd: number;
  latencyMs: number;
  assertions: AssertionResult[];
}

export interface RunResult {
  results: CaseResult[];
  passed: number;
  total: number;
  passRate: number;
  threshold: number;
  ok: boolean;
}

export interface RunOptions {
  judge?: Judge;
  threshold?: number;
}

/**
 * Runs every case of a dataset through the provider and evaluates its
 * assertions, recording cost and latency per case.
 *
 * @param dataset - The validated dataset.
 * @param provider - The completion provider (replay in tests and offline).
 * @param options - Optional judge and threshold override.
 * @returns The run result with per-case results and the overall pass rate.
 * @throws {EvalRunError} Propagates provider, variable and assertion errors.
 */
export async function runDataset(
  dataset: Dataset,
  provider: Provider,
  options: RunOptions = {},
): Promise<RunResult> {
  const threshold = options.threshold ?? dataset.threshold ?? 0;
  const results: CaseResult[] = [];
  for (const datasetCase of dataset.cases) {
    const variables = {
      ...(dataset.variables ?? {}),
      ...(datasetCase.variables ?? {}),
    };
    const prompt = substituteVariables(datasetCase.prompt, variables);
    const completion = await provider.complete(prompt);
    const assertions: AssertionResult[] = [];
    for (const assertion of datasetCase.assertions) {
      assertions.push(await evaluateAssertion(assertion, completion.text, options.judge));
    }
    results.push({
      id: datasetCase.id,
      prompt,
      output: completion.text,
      pass: assertions.every((result) => result.pass),
      costUsd: completion.costUsd,
      latencyMs: completion.latencyMs,
      assertions,
    });
  }
  const passed = results.filter((result) => result.pass).length;
  const total = results.length;
  const passRate = total === 0 ? 1 : passed / total;
  return {
    results,
    passed,
    total,
    passRate,
    threshold,
    ok: passRate >= threshold,
  };
}
