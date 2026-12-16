import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EvalRunError } from "../src/errors.js";
import { buildJudgePrompt, createJudge } from "../src/judge.js";
import type { FixtureRecord } from "../src/provider.js";
import { createReplayProvider, parseFixtureRecord } from "../src/provider.js";
import { runDataset } from "../src/runner.js";
import { validateDataset } from "../src/schema.js";
import { parseYaml } from "../src/yaml.js";

const fixturesUrl = new URL("./fixtures/", import.meta.url);

function loadDataset(name: string) {
  return validateDataset(parseYaml(readFileSync(new URL(name, fixturesUrl), "utf8")));
}

function loadRecords(): FixtureRecord[] {
  return readdirSync(new URL("./replay/", fixturesUrl))
    .filter((name) => name.endsWith(".json"))
    .map((name) =>
      parseFixtureRecord(
        JSON.parse(readFileSync(new URL(`./replay/${name}`, fixturesUrl), "utf8")),
      ),
    );
}

describe("runDataset", () => {
  it("runs the sample dataset from recorded fixtures", async () => {
    const run = await runDataset(loadDataset("dataset.yaml"), createReplayProvider(loadRecords()));
    expect(run.total).toBe(3);
    expect(run.passed).toBe(3);
    expect(run.passRate).toBe(1);
    expect(run.ok).toBe(true);
    const greeting = run.results[0];
    expect(greeting?.prompt).toBe("Greet Ada in a formal way.");
    expect(greeting?.output).toBe("Hello, Ada. I hope this message finds you well.");
    expect(greeting?.costUsd).toBe(0.0004);
    expect(greeting?.latencyMs).toBe(120);
  });

  it("reports a failing case and a pass rate below the threshold", async () => {
    const run = await runDataset(
      loadDataset("dataset-b.yaml"),
      createReplayProvider(loadRecords()),
      { threshold: 1 },
    );
    expect(run.passed).toBe(1);
    expect(run.passRate).toBe(0.5);
    expect(run.ok).toBe(false);
    const refusal = run.results[1];
    expect(refusal?.pass).toBe(false);
    expect(refusal?.assertions[0]?.pass).toBe(false);
  });

  it("evaluates the judge assertion from recorded judge verdicts", async () => {
    const records = loadRecords();
    const judgeRecord = records.find((record) => record.scope === "judge");
    expect(judgeRecord?.prompt).toBe(
      buildJudgePrompt(
        "The sun evaporates water and it falls back to earth as rain.",
        "The sentence mentions evaporation and rain.",
      ),
    );
    const provider = createReplayProvider(records);
    const run = await runDataset(loadDataset("judge.yaml"), provider, {
      judge: createJudge(provider),
    });
    expect(run.ok).toBe(true);
    expect(run.results[0]?.assertions[0]?.type).toBe("judge");
    expect(run.results[0]?.assertions[0]?.detail).toBe("mentions evaporation and rain");
  });

  it("rejects prompts with unknown variables", async () => {
    const dataset = validateDataset(
      parseYaml(
        [
          "cases:",
          "  - id: broken",
          `    prompt: "Hi \${missing}"`,
          "    assertions:",
          "      - type: equals",
          '        expected: "x"',
        ].join("\n"),
      ),
    );
    await expect(runDataset(dataset, createReplayProvider([]))).rejects.toThrow(EvalRunError);
  });

  it("rejects judge assertions when no judge is configured", async () => {
    await expect(
      runDataset(loadDataset("judge.yaml"), createReplayProvider(loadRecords())),
    ).rejects.toThrow(EvalRunError);
  });
});
