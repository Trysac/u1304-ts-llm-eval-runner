import { describe, expect, it } from "vitest";
import type { ComparisonResult } from "../src/compare.js";
import { escapeHtml, renderComparisonReport, renderRunReport } from "../src/report.js";
import type { RunResult } from "../src/runner.js";

const run: RunResult = {
  results: [
    {
      id: "greeting <script>",
      prompt: "p",
      output: "o",
      pass: true,
      costUsd: 0.0004,
      latencyMs: 120,
      assertions: [{ type: "contains", pass: true, detail: "ok" }],
    },
    {
      id: "refusal",
      prompt: "p",
      output: "o",
      pass: false,
      costUsd: 0.0001,
      latencyMs: 40,
      assertions: [{ type: "equals", pass: false, detail: "mismatch" }],
    },
  ],
  passed: 1,
  total: 2,
  passRate: 0.5,
  threshold: 0.75,
  ok: false,
};

describe("escapeHtml", () => {
  it("escapes markup characters", () => {
    expect(escapeHtml('<a href="x">&\'\u003c/a>')).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;",
    );
  });
});

describe("renderRunReport", () => {
  it("renders pass rate, threshold and per-case rows", () => {
    const html = renderRunReport(run);
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("Pass rate: 50.0% (1/2)");
    expect(html).toContain("verdict: FAIL");
    expect(html).toContain("greeting &lt;script&gt;");
    expect(html).toContain("0.0004");
    expect(html).toContain("equals");
  });

  it("renders a passing verdict", () => {
    expect(renderRunReport({ ...run, ok: true })).toContain("verdict: PASS");
  });
});

describe("renderComparisonReport", () => {
  it("renders per-case deltas between two versions", () => {
    const comparison: ComparisonResult = {
      a: run,
      b: { ...run, passRate: 1, ok: true },
      cases: [
        {
          id: "greeting",
          aPass: true,
          bPass: true,
          costDeltaUsd: -0.0002,
          latencyDeltaMs: -70,
        },
      ],
      passRateDelta: 0.5,
    };
    const html = renderComparisonReport(comparison);
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("Pass rate delta: 50.0%");
    expect(html).toContain("-0.0002");
    expect(html).toContain("-70 ms");
    expect(html).toContain("greeting");
  });
});
