import { EvalRunError } from "./errors.js";
import type { Judge } from "./judge.js";
import type { AssertionSpec, AssertionType } from "./schema.js";

/** Minimal JSON Schema subset accepted by `json-schema` assertions. */
export interface JsonSchema {
  type?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
}

export interface AssertionResult {
  type: AssertionType;
  pass: boolean;
  detail: string;
}

/** Maximum schema nesting depth. */
export const MAX_SCHEMA_DEPTH = 32;
/** Maximum model output length in characters. */
export const MAX_OUTPUT_LENGTH = 1_000_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function jsonTypeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return "number";
  return typeof value;
}

/**
 * Validates a value against the supported JSON Schema subset
 * (`type`, `required`, `properties`, `items`).
 *
 * @param schema - The schema to validate against.
 * @param value - The parsed JSON value.
 * @param depth - Internal recursion depth.
 * @returns A list of human-readable errors; empty when the value matches.
 * @throws {EvalRunError} `EVALRUN_ASSERTION` when the schema is nested too
 *   deeply.
 */
export function validateAgainstJsonSchema(schema: JsonSchema, value: unknown, depth = 0): string[] {
  if (depth > MAX_SCHEMA_DEPTH) {
    throw new EvalRunError("EVALRUN_ASSERTION", "json-schema is nested too deeply");
  }
  const errors: string[] = [];
  if (schema.type !== undefined) {
    const actual = jsonTypeOf(value);
    const matches =
      schema.type === actual ||
      (schema.type === "integer" && actual === "number" && Number.isInteger(value));
    if (!matches) {
      errors.push(`expected type ${schema.type} but found ${actual}`);
    }
  }
  if (schema.required !== undefined) {
    if (!isRecord(value)) {
      errors.push("required fields need an object");
    } else {
      for (const key of schema.required) {
        if (!Object.hasOwn(value, key)) {
          errors.push(`missing required field ${key}`);
        }
      }
    }
  }
  if (schema.properties !== undefined && isRecord(value)) {
    for (const [key, sub] of Object.entries(schema.properties)) {
      if (Object.hasOwn(value, key)) {
        errors.push(...validateAgainstJsonSchema(sub, value[key], depth + 1));
      }
    }
  }
  if (schema.items !== undefined && Array.isArray(value)) {
    for (const item of value) {
      errors.push(...validateAgainstJsonSchema(schema.items, item, depth + 1));
    }
  }
  return errors;
}

function truncate(value: string): string {
  return value.length <= 200 ? value : `${value.slice(0, 200)}…`;
}

/**
 * Evaluates one assertion against a recorded model output.
 *
 * @param assertion - The validated assertion.
 * @param output - The recorded model output.
 * @param judge - Optional judge used by `judge` assertions.
 * @returns The assertion result with a pass flag and a safe detail string.
 * @throws {EvalRunError} `EVALRUN_ASSERTION` or `EVALRUN_JUDGE` on oversized
 *   outputs or a `judge` assertion without a judge.
 */
export async function evaluateAssertion(
  assertion: AssertionSpec,
  output: string,
  judge?: Judge,
): Promise<AssertionResult> {
  if (output.length > MAX_OUTPUT_LENGTH) {
    throw new EvalRunError("EVALRUN_ASSERTION", "model output exceeds the maximum length");
  }
  switch (assertion.type) {
    case "equals": {
      const expected = assertion.expected ?? "";
      const pass = output === expected;
      return {
        type: "equals",
        pass,
        detail: pass
          ? "output equals the expected value"
          : "output does not equal the expected value",
      };
    }
    case "contains": {
      const expected = assertion.expected ?? "";
      const pass = output.includes(expected);
      return {
        type: "contains",
        pass,
        detail: pass
          ? "output contains the expected value"
          : "output does not contain the expected value",
      };
    }
    case "regex": {
      const pattern = assertion.pattern ?? "";
      const pass = new RegExp(pattern).test(output);
      return {
        type: "regex",
        pass,
        detail: `pattern ${pass ? "matched" : "did not match"} the output`,
      };
    }
    case "json-schema": {
      let parsed: unknown;
      try {
        parsed = JSON.parse(output);
      } catch {
        return {
          type: "json-schema",
          pass: false,
          detail: "output is not valid JSON",
        };
      }
      const schema = (assertion.schema ?? {}) as JsonSchema;
      const errors = validateAgainstJsonSchema(schema, parsed);
      return {
        type: "json-schema",
        pass: errors.length === 0,
        detail: errors.length === 0 ? "output matches the schema" : truncate(errors.join("; ")),
      };
    }
    case "max-length": {
      const value = assertion.value ?? 0;
      if (typeof value !== "number") {
        throw new EvalRunError("EVALRUN_ASSERTION", "max-length assertion requires a number value");
      }
      const pass = output.length <= value;
      return {
        type: "max-length",
        pass,
        detail: `output length ${output.length} is ${pass ? "within" : "above"} the maximum of ${value}`,
      };
    }
    case "judge": {
      if (judge === undefined) {
        throw new EvalRunError("EVALRUN_JUDGE", "judge assertion requires a judge provider");
      }
      const rubric = assertion.rubric ?? "";
      const verdict = await judge.verdict(output, rubric);
      return {
        type: "judge",
        pass: verdict.pass,
        detail: truncate(verdict.reason),
      };
    }
  }
}
