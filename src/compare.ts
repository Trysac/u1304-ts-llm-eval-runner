import type { Provider } from "./provider.js";
import type { RunOptions, RunResult } from "./runner.js";
import { runDataset } from "./runner.js";
import type { Dataset } from "./schema.js";

export interface CaseComparison {
  id: string;
  aPass: boolean;
  bPass: boolean;
  costDeltaUsd: number;
  latencyDeltaMs: number;
}

export interface ComparisonResult {
  a: RunResult;
  b: RunResult;
  cases: CaseComparison[];
  passRateDelta: number;
}

/**
 * Runs two prompt versions over their datasets with the same provider and
 * computes pass rate, cost and latency deltas per case (matched by id).
 *
 * @param a - The baseline dataset.
 * @param b - The candidate dataset.
 * @param provider - The completion provider shared by both runs.
 * @param options - Optional judge and threshold override.
 * @returns The comparison result with per-case deltas.
 */
export async function compareDatasets(
  a: Dataset,
  b: Dataset,
  provider: Provider,
  options: RunOptions = {},
): Promise<ComparisonResult> {
  const runA = await runDataset(a, provider, options);
  const runB = await runDataset(b, provider, options);
  const mapA = new Map(runA.results.map((result) => [result.id, result]));
  const mapB = new Map(runB.results.map((result) => [result.id, result]));
  const ids: string[] = [];
  for (const result of runA.results) ids.push(result.id);
  for (const result of runB.results) {
    if (!mapA.has(result.id)) ids.push(result.id);
  }
  const cases = ids.map((id) => {
    const caseA = mapA.get(id);
    const caseB = mapB.get(id);
    return {
      id,
      aPass: caseA?.pass ?? false,
      bPass: caseB?.pass ?? false,
      costDeltaUsd: (caseB?.costUsd ?? 0) - (caseA?.costUsd ?? 0),
      latencyDeltaMs: (caseB?.latencyMs ?? 0) - (caseA?.latencyMs ?? 0),
    };
  });
  return {
    a: runA,
    b: runB,
    cases,
    passRateDelta: runB.passRate - runA.passRate,
  };
}
