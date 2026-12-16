import { describe, expect, it } from "vitest";
import type { JsonSchema } from "../src/assertions.js";
import { evaluateAssertion, validateAgainstJsonSchema } from "../src/assertions.js";
import { EvalRunError } from "../src/errors.js";
import type { Judge, JudgeVerdict } from "../src/judge.js";

const calls: Array<[string, string]> = [];

function fakeJudge(verdict: JudgeVerdict): Judge {
  return {
    async verdict(output: string, rubric: string) {
      calls.push([output, rubric]);
      return verdict;
    },
  };
}

describe("evaluateAssertion", () => {
  it("supports equals", async () => {
    const pass = await evaluateAssertion({ type: "equals", expected: "no" }, "no");
    expect(pass.pass).toBe(true);
    const fail = await evaluateAssertion({ type: "equals", expected: "no" }, "yes");
    expect(fail.pass).toBe(false);
  });

  it("supports contains", async () => {
    const pass = await evaluateAssertion({ type: "contains", expected: "Hello" }, "Hello, Ada.");
    expect(pass.pass).toBe(true);
    const fail = await evaluateAssertion({ type: "contains", expected: "Hello" }, "Goodbye, Ada.");
    expect(fail.pass).toBe(false);
  });

  it("supports regex", async () => {
    const pass = await evaluateAssertion({ type: "regex", pattern: "^\\d+ ms$" }, "120 ms");
    expect(pass.pass).toBe(true);
    const fail = await evaluateAssertion({ type: "regex", pattern: "^\\d+ ms$" }, "120 seconds");
    expect(fail.pass).toBe(false);
  });

  it("supports json-schema", async () => {
    const schema: JsonSchema = {
      type: "object",
      required: ["status"],
      properties: { status: { type: "string" } },
    };
    const pass = await evaluateAssertion({ type: "json-schema", schema }, '{"status": "ok"}');
    expect(pass.pass).toBe(true);
    const missing = await evaluateAssertion({ type: "json-schema", schema }, '{"other": 1}');
    expect(missing.pass).toBe(false);
    expect(missing.detail).toContain("status");
    const notJson = await evaluateAssertion({ type: "json-schema", schema }, "not json at all");
    expect(notJson.pass).toBe(false);
    expect(notJson.detail).toBe("output is not valid JSON");
  });

  it("supports max-length", async () => {
    const pass = await evaluateAssertion({ type: "max-length", value: 3 }, "abc");
    expect(pass.pass).toBe(true);
    const fail = await evaluateAssertion({ type: "max-length", value: 3 }, "abcd");
    expect(fail.pass).toBe(false);
    expect(fail.detail).toContain("4");
  });

  it("supports the judge assertion", async () => {
    const pass = await evaluateAssertion(
      { type: "judge", rubric: "be polite" },
      "Hello!",
      fakeJudge({ pass: true, reason: "matches the rubric" }),
    );
    expect(pass.pass).toBe(true);
    expect(pass.detail).toBe("matches the rubric");
    expect(calls[0]?.[0]).toBe("Hello!");
    expect(calls[0]?.[1]).toBe("be polite");
    const fail = await evaluateAssertion(
      { type: "judge", rubric: "be polite" },
      "Hello!",
      fakeJudge({ pass: false, reason: "too terse" }),
    );
    expect(fail.pass).toBe(false);
  });

  it("rejects a judge assertion without a judge", async () => {
    await expect(
      evaluateAssertion({ type: "judge", rubric: "be polite" }, "Hello!"),
    ).rejects.toThrow(EvalRunError);
  });

  it("truncates long details to 200 characters of input", async () => {
    const reason = "r".repeat(300);
    const result = await evaluateAssertion(
      { type: "judge", rubric: "be polite" },
      "Hello!",
      fakeJudge({ pass: true, reason }),
    );
    expect(result.detail.length).toBe(201);
    expect(result.detail.endsWith("…")).toBe(true);
  });

  it("rejects outputs above the size limit", async () => {
    await expect(
      evaluateAssertion({ type: "equals", expected: "x" }, "x".repeat(1_000_001)),
    ).rejects.toThrow(EvalRunError);
  });
});

describe("validateAgainstJsonSchema", () => {
  it("validates nested objects and arrays", () => {
    const schema: JsonSchema = {
      type: "object",
      required: ["items"],
      properties: {
        items: { type: "array", items: { type: "integer" } },
      },
    };
    expect(validateAgainstJsonSchema(schema, { items: [1, 2] })).toEqual([]);
    const errors = validateAgainstJsonSchema(schema, { items: [1, "x"] });
    expect(errors[0]).toContain("integer");
  });

  it("rejects values with the wrong top-level type", () => {
    const errors = validateAgainstJsonSchema({ type: "string" }, 42);
    expect(errors).toEqual(["expected type string but found number"]);
  });

  it("reports missing required fields on non-objects", () => {
    const errors = validateAgainstJsonSchema({ required: ["status"] }, "nope");
    expect(errors[0]).toContain("required");
  });

  it("enforces the schema depth limit", () => {
    let schema: JsonSchema = { type: "string" };
    for (let i = 0; i < 40; i += 1) schema = { items: schema };
    let value: unknown = "x";
    for (let i = 0; i < 40; i += 1) value = [value];
    expect(() => validateAgainstJsonSchema(schema, value)).toThrow(EvalRunError);
  });
});
