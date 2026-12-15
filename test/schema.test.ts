import { describe, expect, it } from "vitest";
import { EvalRunError } from "../src/errors.js";
import {
  MAX_ASSERTIONS_PER_CASE,
  MAX_CASES,
  MAX_ID_LENGTH,
  MAX_PROMPT_LENGTH,
  substituteVariables,
  validateDataset,
} from "../src/schema.js";

function baseDataset(): Record<string, unknown> {
  return {
    cases: [
      {
        id: "greeting",
        prompt: `Hello \${name}`,
        variables: { name: "Ada" },
        assertions: [{ type: "equals", expected: "Hello Ada" }],
      },
    ],
  };
}

describe("validateDataset", () => {
  it("accepts a valid dataset with threshold and variables", () => {
    const dataset = validateDataset({
      ...baseDataset(),
      threshold: 0.75,
      variables: { tone: "formal", count: 2, strict: true },
    });
    expect(dataset.threshold).toBe(0.75);
    expect(dataset.variables?.tone).toBe("formal");
    expect(dataset.cases[0]?.id).toBe("greeting");
    expect(dataset.cases[0]?.variables?.name).toBe("Ada");
  });

  it("rejects non-mapping datasets", () => {
    for (const bad of [null, "text", [], 3]) {
      expect(() => validateDataset(bad)).toThrow(EvalRunError);
    }
  });

  it("rejects missing or empty cases", () => {
    expect(() => validateDataset({})).toThrow(EvalRunError);
    expect(() => validateDataset({ cases: [] })).toThrow(EvalRunError);
  });

  it("rejects datasets with too many cases", () => {
    const cases = Array.from({ length: MAX_CASES + 1 }, (_, i) => ({
      id: `case-${i}`,
      prompt: "p",
      assertions: [],
    }));
    expect(() => validateDataset({ cases })).toThrow(EvalRunError);
  });

  it("rejects invalid case ids", () => {
    expect(() => validateDataset({ cases: [{ prompt: "p", assertions: [] }] })).toThrow(
      EvalRunError,
    );
    expect(() =>
      validateDataset({
        cases: [{ id: "", prompt: "p", assertions: [] }],
      }),
    ).toThrow(EvalRunError);
    expect(() =>
      validateDataset({
        cases: [{ id: "x".repeat(MAX_ID_LENGTH + 1), prompt: "p", assertions: [] }],
      }),
    ).toThrow(EvalRunError);
    expect(() =>
      validateDataset({
        cases: [
          { id: "dup", prompt: "p", assertions: [] },
          { id: "dup", prompt: "p", assertions: [] },
        ],
      }),
    ).toThrow(EvalRunError);
  });

  it("rejects invalid prompts", () => {
    expect(() =>
      validateDataset({
        cases: [{ id: "x", prompt: 1, assertions: [] }],
      }),
    ).toThrow(EvalRunError);
    expect(() =>
      validateDataset({
        cases: [{ id: "x", prompt: "p".repeat(MAX_PROMPT_LENGTH + 1), assertions: [] }],
      }),
    ).toThrow(EvalRunError);
  });

  it("rejects invalid assertions", () => {
    const bad = (assertions: unknown) =>
      validateDataset({ cases: [{ id: "x", prompt: "p", assertions }] });
    expect(() => bad("nope")).toThrow(EvalRunError);
    expect(() => bad([{ type: "unknown" }])).toThrow(EvalRunError);
    expect(() => bad([{ type: "equals" }])).toThrow(EvalRunError);
    expect(() => bad([{ type: "contains", expected: 1 }])).toThrow(EvalRunError);
    expect(() => bad([{ type: "regex" }])).toThrow(EvalRunError);
    expect(() => bad([{ type: "regex", pattern: "(" }])).toThrow(EvalRunError);
    expect(() => bad([{ type: "json-schema" }])).toThrow(EvalRunError);
    expect(() => bad([{ type: "json-schema", schema: "x" }])).toThrow(EvalRunError);
    expect(() => bad([{ type: "max-length", value: -1 }])).toThrow(EvalRunError);
    expect(() => bad([{ type: "judge" }])).toThrow(EvalRunError);
    expect(() =>
      bad(
        Array.from({ length: MAX_ASSERTIONS_PER_CASE + 1 }, () => ({
          type: "equals",
          expected: "e",
        })),
      ),
    ).toThrow(EvalRunError);
  });

  it("rejects invalid thresholds and variables", () => {
    expect(() => validateDataset({ ...baseDataset(), threshold: 2 })).toThrow(EvalRunError);
    expect(() => validateDataset({ ...baseDataset(), variables: { tone: null } })).toThrow(
      EvalRunError,
    );
    expect(() =>
      validateDataset({
        cases: [{ id: "x", prompt: "p", variables: { a: {} }, assertions: [] }],
      }),
    ).toThrow(EvalRunError);
  });
});

describe("substituteVariables", () => {
  it("substitutes strings, numbers and booleans", () => {
    const result = substituteVariables(`\${a} \${b} \${c}`, {
      a: "x",
      b: 2,
      c: true,
    });
    expect(result).toBe("x 2 true");
  });

  it("leaves prompts without placeholders untouched", () => {
    expect(substituteVariables("plain prompt", {})).toBe("plain prompt");
  });

  it("rejects unknown variables", () => {
    expect(() => substituteVariables(`hi \${missing}`, {})).toThrow(EvalRunError);
  });

  it("rejects prompts above the size limit", () => {
    expect(() => substituteVariables("x".repeat(MAX_PROMPT_LENGTH + 1), {})).toThrow(EvalRunError);
  });
});
