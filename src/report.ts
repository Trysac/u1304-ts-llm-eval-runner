import type { ComparisonResult } from "./compare.js";
import type { CaseResult, RunResult } from "./runner.js";

/**
 * Escapes the five HTML-significant characters.
 *
 * @param value - Untrusted text.
 * @returns HTML-safe text.
 */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function runRow(result: CaseResult): string {
  const failed = result.assertions
    .filter((assertion) => !assertion.pass)
    .map((assertion) => assertion.type)
    .join(", ");
  const cells = [
    escapeHtml(result.id),
    result.pass ? "pass" : "fail",
    result.costUsd.toFixed(4),
    `${result.latencyMs} ms`,
    escapeHtml(failed),
  ];
  return `      <tr><td>${cells.join("</td><td>")}</td></tr>`;
}

/**
 * Renders a single run as a self-contained HTML report.
 *
 * @param run - The run result.
 * @param title - Report title.
 * @returns The HTML document.
 */
export function renderRunReport(run: RunResult, title = "Eval run report"): string {
  const rows = run.results.map(runRow).join("\n");
  const rate = `${(run.passRate * 100).toFixed(1)}% (${run.passed}/${run.total})`;
  const limit = `${(run.threshold * 100).toFixed(1)}%`;
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body>
<h1>${escapeHtml(title)}</h1>
<p>Pass rate: ${rate}; threshold: ${limit}; verdict: ${run.ok ? "PASS" : "FAIL"}</p>
<table>
<thead><tr><th>Case</th><th>Result</th><th>Cost (USD)</th><th>Latency</th><th>Failed assertions</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
</body>
</html>
`;
}

/**
 * Renders a two-version comparison as a self-contained HTML report with
 * pass rate, cost and latency deltas per case.
 *
 * @param comparison - The comparison result.
 * @param title - Report title.
 * @returns The HTML document.
 */
export function renderComparisonReport(
  comparison: ComparisonResult,
  title = "Prompt comparison report",
): string {
  const rows = comparison.cases
    .map((comparisonCase) => {
      const cells = [
        escapeHtml(comparisonCase.id),
        comparisonCase.aPass ? "pass" : "fail",
        comparisonCase.bPass ? "pass" : "fail",
        comparisonCase.costDeltaUsd.toFixed(4),
        `${comparisonCase.latencyDeltaMs} ms`,
      ];
      return `      <tr><td>${cells.join("</td><td>")}</td></tr>`;
    })
    .join("\n");
  const rateA = `${(comparison.a.passRate * 100).toFixed(1)}%`;
  const rateB = `${(comparison.b.passRate * 100).toFixed(1)}%`;
  const delta = `${(comparison.passRateDelta * 100).toFixed(1)}%`;
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body>
<h1>${escapeHtml(title)}</h1>
<p>Version A pass rate: ${rateA}; version B pass rate: ${rateB}; Pass rate delta: ${delta}</p>
<table>
<thead><tr><th>Case</th><th>A</th><th>B</th><th>Cost delta (USD)</th><th>Latency delta</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
</body>
</html>
`;
}
