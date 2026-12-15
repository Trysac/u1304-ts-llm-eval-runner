import type { JsonSchema } from "./assertions.js";
import { EvalRunError } from "./errors.js";

/** Assertion kinds supported by the runner. */
export const ASSERTION_TYPES = [
  "equals",
  "contains",
  "regex",
  "json-schema",
  "max-length",
  "judge",
] as const;

export type AssertionType = (typeof ASSERTION_TYPES)[number];

export type VariableValue = string | number | boolean;

export interface AssertionSpec {
  type: AssertionType;
  expected?: string;
  pattern?: string;
  schema?: JsonSchema;
  value?: number;
  rubric?: string;
}

export interface DatasetCase {
  id: string;
  prompt: string;
  variables?: Record<string, VariableValue>;
  assertions: AssertionSpec[];
}

export interface Dataset {
  threshold?: number;
  variables?: Record<string, VariableValue>;
  cases: DatasetCase[];
}

/** Maximum number of cases per dataset. */
export const MAX_CASES = 10_000;
/** Maximum number of assertions per case. */
export const MAX_ASSERTIONS_PER_CASE = 1_000;
/** Maximum prompt length in characters. */
export const MAX_PROMPT_LENGTH = 100_000;
/** Maximum case id length in characters. */
export const MAX_ID_LENGTH = 200;

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new EvalRunError("EVALRUN_DATASET", `${what} must be a mapping`);
  }
  return value as Record<string, unknown>;
}

function requireString(source: Record<string, unknown>, key: string, what: string): string {
  const value = source[key];
  if (typeof value !== "string") {
    throw new EvalRunError("EVALRUN_DATASET", `${what} requires a string "${key}"`);
  }
  return value;
}

function validateVariables(raw: unknown, what: string): Record<string, VariableValue> | undefined {
  if (raw === undefined) return undefined;
  const record = asRecord(raw, what);
  const result: Record<string, VariableValue> = {};
  for (const [key, value] of Object.entries(record)) {
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
      throw new EvalRunError(
        "EVALRUN_DATASET",
        `${what} values must be strings, numbers or booleans`,
      );
    }
    result[key] = value;
  }
  return result;
}

/**
 * Validates one raw assertion mapping into an `AssertionSpec`.
 *
 * @param raw - The raw assertion from the parsed YAML document.
 * @returns The validated assertion.
 * @throws {EvalRunError} `EVALRUN_DATASET` on invalid assertions.
 */
export function validateAssertion(raw: unknown): AssertionSpec {
  const source = asRecord(raw, "assertion");
  const type = source.type;
  if (typeof type !== "string" || !(ASSERTION_TYPES as readonly string[]).includes(type)) {
    throw new EvalRunError(
      "EVALRUN_DATASET",
      `assertion type must be one of ${ASSERTION_TYPES.join(", ")}`,
    );
  }
  const assertionType = type as AssertionType;
  switch (assertionType) {
    case "equals":
    case "contains":
      return {
        type: assertionType,
        expected: requireString(source, "expected", `${type} assertion`),
      };
    case "regex": {
      const pattern = requireString(source, "pattern", "regex assertion");
      try {
        new RegExp(pattern);
      } catch {
        throw new EvalRunError("EVALRUN_DATASET", "regex assertion pattern is invalid");
      }
      return { type: assertionType, pattern };
    }
    case "json-schema": {
      const schema = source.schema;
      if (typeof schema !== "object" || schema === null || Array.isArray(schema)) {
        throw new EvalRunError("EVALRUN_DATASET", "json-schema assertion requires a schema object");
      }
      return { type: assertionType, schema: schema as JsonSchema };
    }
    case "max-length": {
      const value = source.value;
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
        throw new EvalRunError(
          "EVALRUN_DATASET",
          "max-length assertion requires a non-negative number value",
        );
      }
      return { type: assertionType, value };
    }
    case "judge":
      return {
        type: assertionType,
        rubric: requireString(source, "rubric", "judge assertion"),
      };
  }
}

/**
 * Validates a parsed YAML document as an eval dataset.
 *
 * @param data - The parsed YAML document.
 * @returns The validated dataset.
 * @throws {EvalRunError} `EVALRUN_DATASET` on any invalid structure.
 */
export function validateDataset(data: unknown): Dataset {
  const root = asRecord(data, "dataset");
  const dataset: Dataset = { cases: [] };
  const thresholdRaw = root.threshold;
  if (thresholdRaw !== undefined) {
    if (
      typeof thresholdRaw !== "number" ||
      !Number.isFinite(thresholdRaw) ||
      thresholdRaw < 0 ||
      thresholdRaw > 1
    ) {
      throw new EvalRunError("EVALRUN_DATASET", "threshold must be a number between 0 and 1");
    }
    dataset.threshold = thresholdRaw;
  }
  const variables = validateVariables(root.variables, "dataset variables");
  if (variables !== undefined) dataset.variables = variables;
  const casesRaw = root.cases;
  if (!Array.isArray(casesRaw) || casesRaw.length === 0) {
    throw new EvalRunError("EVALRUN_DATASET", "cases must be a non-empty array");
  }
  if (casesRaw.length > MAX_CASES) {
    throw new EvalRunError("EVALRUN_DATASET", "dataset has too many cases");
  }
  const seen = new Set<string>();
  for (const rawCase of casesRaw) {
    const source = asRecord(rawCase, "case");
    const id = requireString(source, "id", "case");
    if (id === "") {
      throw new EvalRunError("EVALRUN_DATASET", "case id must not be empty");
    }
    if (id.length > MAX_ID_LENGTH) {
      throw new EvalRunError("EVALRUN_DATASET", "case id is too long");
    }
    if (seen.has(id)) {
      throw new EvalRunError("EVALRUN_DATASET", `duplicate case id "${id.slice(0, 50)}"`);
    }
    seen.add(id);
    const prompt = requireString(source, "prompt", `case "${id.slice(0, 50)}"`);
    if (prompt.length > MAX_PROMPT_LENGTH) {
      throw new EvalRunError("EVALRUN_DATASET", "case prompt is too long");
    }
    const caseVariables = validateVariables(source.variables, "case variables");
    const assertionsRaw = source.assertions;
    if (!Array.isArray(assertionsRaw)) {
      throw new EvalRunError("EVALRUN_DATASET", "assertions must be an array");
    }
    if (assertionsRaw.length > MAX_ASSERTIONS_PER_CASE) {
      throw new EvalRunError("EVALRUN_DATASET", "case has too many assertions");
    }
    const datasetCase: DatasetCase = {
      id,
      prompt,
      assertions: assertionsRaw.map(validateAssertion),
    };
    if (caseVariables !== undefined) datasetCase.variables = caseVariables;
    dataset.cases.push(datasetCase);
  }
  return dataset;
}

/**
 * Substitutes `${name}` placeholders from `variables` into `prompt`.
 *
 * @param prompt - The prompt template.
 * @param variables - The variables in scope for this case.
 * @returns The prompt with all placeholders replaced.
 * @throws {EvalRunError} `EVALRUN_PROMPT` or `EVALRUN_VARIABLE` on oversized
 *   prompts or placeholders without a matching variable.
 */
export function substituteVariables(
  prompt: string,
  variables: Record<string, VariableValue>,
): string {
  if (prompt.length > MAX_PROMPT_LENGTH) {
    throw new EvalRunError("EVALRUN_PROMPT", "prompt exceeds the maximum length");
  }
  return prompt.replace(/\$\{([^}]+)\}/g, (_match: string, name: string) => {
    if (!Object.hasOwn(variables, name)) {
      throw new EvalRunError("EVALRUN_VARIABLE", `Unknown variable "${name.slice(0, 50)}"`);
    }
    return String(variables[name]);
  });
}
