import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { compareDatasets } from "./compare.js";
import { EvalRunError } from "./errors.js";
import type { Judge } from "./judge.js";
import { createJudge } from "./judge.js";
import { createFillingProvider, createOpenAiProvider } from "./openai.js";
import type { FixtureRecord, Provider } from "./provider.js";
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
  /** Creates a directory and its parents. Needed by `--record`. */
  mkdir?(path: string): Promise<void>;
  /** Environment variables. Needed by `--record`. */
  env?: Readonly<Record<string, string | undefined>>;
}

/** Default IO dependencies backed by `node:fs/promises` and `console.log`. */
export const defaultCliDeps: CliDeps = {
  readFile: (path) => readFile(path, "utf8"),
  readdir: (path) => readdir(path),
  writeFile: (path, content) => writeFile(path, content, "utf8"),
  log: (message) => console.log(message),
  mkdir: async (path) => {
    await mkdir(path, { recursive: true });
  },
  env: process.env,
};

const USAGE = [
  "usage: evalrun run <dataset.yaml> <answers> [--report <out.html>] [--threshold <n>]",
  "       evalrun compare a.yaml b.yaml <answers> [--report <out.html>] [--threshold <n>]",
  "answers: --replay <fixtures-dir>                  only recorded answers",
  "         --record <fixtures-dir> --model <name>   ask the server for the missing ones and record them",
  "         [--input-price <usd>] [--output-price <usd>]   per million tokens",
  "The server is EVALRUN_BASE_URL, with the OpenAI chat completions API; its key is EVALRUN_API_KEY.",
].join("\n");

interface CliArgs {
  command: string;
  positionals: string[];
  replay: string | undefined;
  record: string | undefined;
  model: string | undefined;
  inputPrice: number;
  outputPrice: number;
  report: string | undefined;
  threshold: number | undefined;
}

const TEXT_FLAGS = new Set(["--replay", "--record", "--model", "--report"]);
const NUMBER_FLAGS = new Map([
  ["--threshold", { max: 1, expected: "a number between 0 and 1" }],
  ["--input-price", { max: 1_000_000, expected: "a non-negative number" }],
  ["--output-price", { max: 1_000_000, expected: "a non-negative number" }],
]);

function parseArgs(argv: readonly string[]): CliArgs {
  const positionals: string[] = [];
  const texts = new Map<string, string>();
  const numbers = new Map<string, number>();
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    const number = NUMBER_FLAGS.get(arg);
    if (number === undefined && !TEXT_FLAGS.has(arg)) {
      positionals.push(arg);
      continue;
    }
    i += 1;
    const value = argv[i];
    if (number !== undefined) {
      const parsed = Number(value);
      if (value === undefined || !(parsed >= 0 && parsed <= number.max)) {
        throw new EvalRunError("EVALRUN_USAGE", `${arg} requires ${number.expected}\n${USAGE}`);
      }
      numbers.set(arg, parsed);
    } else if (value === undefined) {
      throw new EvalRunError("EVALRUN_USAGE", `${arg} requires a value\n${USAGE}`);
    } else {
      texts.set(arg, value);
    }
  }
  return {
    command: argv[0] ?? "",
    positionals,
    replay: texts.get("--replay"),
    record: texts.get("--record"),
    model: texts.get("--model"),
    inputPrice: numbers.get("--input-price") ?? 0,
    outputPrice: numbers.get("--output-price") ?? 0,
    report: texts.get("--report"),
    threshold: numbers.get("--threshold"),
  };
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

async function openProvider(args: CliArgs, deps: CliDeps): Promise<Provider> {
  const { replay, record, model } = args;
  if ((replay === undefined) === (record === undefined)) {
    throw new EvalRunError(
      "EVALRUN_USAGE",
      `${args.command} requires either --replay or --record\n${USAGE}`,
    );
  }
  if (replay !== undefined) return createReplayProvider(await loadFixtures(deps, replay));
  const dir = record ?? "";
  const baseUrl = deps.env?.EVALRUN_BASE_URL;
  if (model === undefined || !baseUrl) {
    throw new EvalRunError(
      "EVALRUN_USAGE",
      `--record requires --model and the EVALRUN_BASE_URL variable\n${USAGE}`,
    );
  }
  const live = createOpenAiProvider({
    baseUrl,
    model,
    apiKey: deps.env?.EVALRUN_API_KEY ?? "",
    inputPrice: args.inputPrice,
    outputPrice: args.outputPrice,
  });
  try {
    await deps.mkdir?.(dir);
  } catch {
    throw new EvalRunError("EVALRUN_IO", `cannot create fixture directory ${dir}`);
  }
  return createFillingProvider(await loadFixtures(deps, dir), live, (key, fixture) =>
    deps.writeFile(`${dir}/${key.replace(":", "-")}.json`, `${JSON.stringify(fixture, null, 2)}\n`),
  );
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
  const dataset = await readDataset(deps, datasetPath);
  const provider = await openProvider(args, deps);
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
  const datasetA = await readDataset(deps, pathA);
  const datasetB = await readDataset(deps, pathB);
  const provider = await openProvider(args, deps);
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
 * versions. With `--replay <dir>` the answers come from recorded fixtures only;
 * with `--record <dir>` the missing ones are asked to a live server and
 * recorded. The exit code is 0 on success, 1 when the pass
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
