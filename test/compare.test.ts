import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareDatasets } from "../src/compare.js";
import { createReplayProvider, parseFixtureRecord } from "../src/provider.js";
import { validateDataset } from "../src/schema.js";
import { parseYaml } from "../src/yaml.js";

const fixturesUrl = new URL("./fixtures/", import.meta.url);

function loadDataset(name: string) {
  return validateDataset(parseYaml(readFileSync(new URL(name, fixturesUrl), "utf8")));
}

function loadRecords() {
  return readdirSync(new URL("./replay/", fixturesUrl))
    .filter((name) => name.endsWith(".json"))
    .map((name) =>
      parseFixtureRecord(
        JSON.parse(readFileSync(new URL(`./replay/${name}`, fixturesUrl), "utf8")),
      ),
    );
}

describe("compareDatasets", () => {
  it("compares two prompt versions per case", async () => {
    const comparison = await compareDatasets(
      loadDataset("dataset.yaml"),
      loadDataset("dataset-b.yaml"),
      createReplayProvider(loadRecords()),
    );
    expect(comparison.passRateDelta).toBe(-0.5);
    const greeting = comparison.cases.find((c) => c.id === "greeting");
    expect(greeting?.aPass).toBe(true);
    expect(greeting?.bPass).toBe(true);
    expect(greeting?.costDeltaUsd).toBeCloseTo(-0.0002, 6);
    expect(greeting?.latencyDeltaMs).toBe(-70);
    const refusal = comparison.cases.find((c) => c.id === "refusal");
    expect(refusal?.aPass).toBe(true);
    expect(refusal?.bPass).toBe(false);
    const structured = comparison.cases.find((c) => c.id === "structured");
    expect(structured?.aPass).toBe(true);
    expect(structured?.bPass).toBe(false);
    expect(structured?.costDeltaUsd).toBeCloseTo(-0.0003, 6);
  });

  it("reports zero deltas for identical datasets", async () => {
    const dataset = loadDataset("dataset.yaml");
    const comparison = await compareDatasets(dataset, dataset, createReplayProvider(loadRecords()));
    expect(comparison.passRateDelta).toBe(0);
    expect(comparison.cases.every((c) => c.costDeltaUsd === 0)).toBe(true);
    expect(comparison.cases.every((c) => c.latencyDeltaMs === 0)).toBe(true);
  });
});
