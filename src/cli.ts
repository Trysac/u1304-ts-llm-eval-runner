import { readdir, readFile, writeFile } from "node:fs/promises";
import { compareDatasets } from "./compare.js";
import { EvalRunError } from "./errors.js";
import type { Judge } from "./judge.js";
import { createJudge } from "./judge.js";
import type { FixtureRecord } from "./provider.js";
import { createReplayProvider, parseFixtureRecord } from "./provider.js";
import { renderComparisonReport, renderRunReport } from "./report.js";
import type { RunOptions } from "./runner.js";
import { runDataset } from "./runner.js";
import type { Dataset } from "./schema.js";
import { validateDataset } from "./schema.js";
import { parseYaml } from "./yaml.js";

export interface CliDeps {
  readFile(path: string): Promise<string>;
  readdir(path: string): Promise<string[]>;
  writeFile(path: string, content: string): Promise<void>;
  log(message: string): void;
}

/** Default IO dependencies backed by `node:fs/promises` and `console.log`. */
export const defaultCliDeps: CliDeps = {
  readFile: (path) => readFile(path, "utf8"),
  readdir: (path) => readdir(path),
  writeFile: (path, content) => writeFile(path, content, "utf8"),
  log: (message) => console.log(message),
};

const USAGE = [
  "usage: evalrun run <dataset.yaml> --replay <fixtures-dir> [--report <out.html>] [--threshold <n>]",
  "       evalrun compare a.yaml b.yaml --replay <fixtures-dir> [--report <out.html>] [--threshold <n>]",
].join("\n");

interface CliArgs {
  command: string;
  positionals: string[];
  replay: string | undefined;
  report: string | undefined;
  threshold: number | undefined;
}

function parseArgs(argv: readonly string[]): CliArgs {
  const command = argv[0] ?? "";
  const positionals: string[] = [];
  let replay: string | undefined;
  let report: string | undefined;
  let threshold: number | undefined;
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === "--replay" || arg === "--report") {
      const value = argv[i + 1];
      if (value === undefined) {
        throw new EvalRunError("EVALRUN_USAGE", `${arg} requires a value\n${USAGE}`);
      }
      i += 1;
      if (arg === "--replay") replay = value;
      else report = value;
    } else if (arg === "--threshold") {
      const value = argv[i + 1];
      const parsed = Number(value);
      if (value === undefined || !Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
        throw new EvalRunError(
          "EVALRUN_USAGE",
          `--threshold requires a number between 0 and 1\n${USAGE}`,
        );
      }
      i += 1;
      threshold = parsed;
    } else {
      positionals.push(arg);
    }
  }
  return { command, positionals, replay, report, threshold };
}

async function readDataset(deps: CliDeps, path: string): Promise<Dataset> {
  let raw: string;
  try {
    raw = await deps.readFile(path);
  } catch {
    throw new EvalRunError("EVALRUN_IO", `cannot read dataset ${path}`);
  }
  return validateDataset(parseYaml(raw));
}

async function loadFixtures(deps: CliDeps, dir: string): Promise<FixtureRecord[]> {
  let names: string[];
  try {
    names = await deps.readdir(dir);
  } catch {
    throw new EvalRunError("EVALRUN_IO", `cannot read fixture directory ${dir}`);
  }
  const records: FixtureRecord[] = [];
  for (const name of names.filter((n) => n.endsWith(".json")).sort()) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await deps.readFile(`${dir}/${name}`));
    } catch {
      throw new EvalRunError("EVALRUN_FIXTURE", `fixture ${name} is not valid JSON`);
    }
    records.push(parseFixtureRecord(parsed));
  }
  return records;
}

function buildOptions(threshold: number | undefined, judge: Judge): RunOptions {
  const options: RunOptions = { judge };
  if (threshold !== undefined) options.threshold = threshold;
  return options;
}

async function commandRun(args: CliArgs, deps: CliDeps): Promise<number> {
  const datasetPath = args.positionals[0];
  if (datasetPath === undefined) {
    throw new EvalRunError("EVALRUN_USAGE", `run requires a dataset path\n${USAGE}`);
  }
  if (args.replay === undefined) {
    throw new EvalRunError(
      "EVALRUN_USAGE",
      "run requires --replay <fixtures-dir>; provider calls use recorded fixtures only",
    );
  }
  const dataset = await readDataset(deps, datasetPath);
  const provider = createReplayProvider(await loadFixtures(deps, args.replay));
  const options = buildOptions(args.threshold, createJudge(provider));
  const run = await runDataset(dataset, provider, options);
  if (args.report !== undefined) {
    await deps.writeFile(args.report, renderRunReport(run));
  }
  const rate = `${(run.passRate * 100).toFixed(1)}% (${run.passed}/${run.total})`;
  const limit = `${(run.threshold * 100).toFixed(1)}%`;
  deps.log(`Pass rate: ${rate}; threshold: ${limit}`);
  return run.ok ? 0 : 1;
}

async function commandCompare(args: CliArgs, deps: CliDeps): Promise<number> {
  const pathA = args.positionals[0];
  const pathB = args.positionals[1];
  if (pathA === undefined || pathB === undefined) {
    throw new EvalRunError("EVALRUN_USAGE", `compare requires two dataset paths\n${USAGE}`);
  }
  if (args.replay === undefined) {
    throw new EvalRunError(
      "EVALRUN_USAGE",
      "compare requires --replay <fixtures-dir>; provider calls use recorded fixtures only",
    );
  }
  const datasetA = await readDataset(deps, pathA);
  const datasetB = await readDataset(deps, pathB);
  const provider = createReplayProvider(await loadFixtures(deps, args.replay));
  const options = buildOptions(args.threshold, createJudge(provider));
  const comparison = await compareDatasets(datasetA, datasetB, provider, options);
  if (args.report !== undefined) {
    await deps.writeFile(args.report, renderComparisonReport(comparison));
  }
  const delta = `${(comparison.passRateDelta * 100).toFixed(1)}%`;
  const rateB = `${(comparison.b.passRate * 100).toFixed(1)}%`;
  deps.log(`Pass rate delta: ${delta}; version B pass rate: ${rateB}`);
  return comparison.b.ok ? 0 : 1;
}

/**
 * Runs the eval CLI. `run` executes one dataset; `compare` runs two prompt
 * versions. `--replay <dir>` is required: provider calls are answered from
 * recorded fixtures only. The exit code is 0 on success, 1 when the pass
 * rate falls below the configured threshold and 2 on usage or data errors.
 *
 * @param argv - The CLI arguments without the executable name.
 * @param deps - Injectable IO dependencies (defaults to real files).
 * @returns The process exit code.
 * @throws {EvalRunError} Re-throws unexpected errors after logging expected
 *   ones; only non-`EvalRunError` failures propagate.
 */
export async function runCli(
  argv: readonly string[],
  deps: CliDeps = defaultCliDeps,
): Promise<number> {
  try {
    const args = parseArgs(argv);
    if (args.command === "run") return await commandRun(args, deps);
    if (args.command === "compare") return await commandCompare(args, deps);
    deps.log(USAGE);
    return 2;
  } catch (error) {
    if (error instanceof EvalRunError) {
      deps.log(`error: ${error.message}`);
      return 2;
    }
    throw error;
  }
}
