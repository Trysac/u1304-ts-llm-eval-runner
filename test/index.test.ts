import { describe, expect, it } from "vitest";
import * as api from "../src/index.js";

describe("public API", () => {
  it("exports the documented surface", () => {
    for (const name of [
      "EvalRunError",
      "parseYaml",
      "validateDataset",
      "substituteVariables",
      "evaluateAssertion",
      "validateAgainstJsonSchema",
      "createReplayProvider",
      "createRecordingProvider",
      "fixtureKey",
      "parseFixtureRecord",
      "buildJudgePrompt",
      "createJudge",
      "parseJudgeVerdict",
      "runDataset",
      "compareDatasets",
      "escapeHtml",
      "renderRunReport",
      "renderComparisonReport",
      "runCli",
      "defaultCliDeps",
    ]) {
      expect(api).toHaveProperty(name);
    }
  });

  it("runs an end-to-end eval from the entry point", async () => {
    const dataset = api.validateDataset(
      api.parseYaml(
        [
          "cases:",
          "  - id: smoke",
          '    prompt: "Say ok."',
          "    assertions:",
          "      - type: equals",
          '        expected: "ok"',
        ].join("\n"),
      ),
    );
    const provider = api.createReplayProvider([
      { prompt: "Say ok.", text: "ok", costUsd: 0.0001, latencyMs: 10 },
    ]);
    const run = await api.runDataset(dataset, provider);
    expect(run.ok).toBe(true);
    expect(run.passRate).toBe(1);
    expect(run.results[0]?.costUsd).toBe(0.0001);
  });

  it("uses one typed error with a stable code", () => {
    const error = new api.EvalRunError("EVALRUN_TEST", "boom");
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe("EVALRUN_TEST");
  });
});
