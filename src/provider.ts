import { createHash } from "node:crypto";
import { EvalRunError } from "./errors.js";

export interface Completion {
  text: string;
  costUsd: number;
  latencyMs: number;
}

export type FixtureScope = "completion" | "judge";

export interface Provider {
  complete(prompt: string, scope?: FixtureScope): Promise<Completion>;
}

export interface FixtureRecord {
  prompt: string;
  scope?: FixtureScope;
  text: string;
  costUsd: number;
  latencyMs: number;
}

/** Scope used for regular model completions. */
export const COMPLETION_SCOPE = "completion";
/** Scope used for LLM judge replies. */
export const JUDGE_SCOPE = "judge";
/** Maximum prompt length in characters. */
export const MAX_PROMPT_LENGTH = 100_000;
/** Maximum number of fixtures in one replay store. */
export const MAX_FIXTURES = 10_000;

/**
 * Computes the deterministic fixture key for a prompt: the scope and the
 * sha256 of `scope + "\n" + prompt`.
 *
 * @param scope - The fixture scope.
 * @param prompt - The exact prompt text.
 * @returns The fixture key.
 * @throws {EvalRunError} `EVALRUN_PROMPT` on oversized prompts.
 */
export function fixtureKey(scope: string, prompt: string): string {
  if (prompt.length > MAX_PROMPT_LENGTH) {
    throw new EvalRunError("EVALRUN_PROMPT", "prompt exceeds the maximum length");
  }
  const digest = createHash("sha256")
    .update(scope, "utf8")
    .update("\n", "utf8")
    .update(prompt, "utf8")
    .digest("hex");
  return `${scope}:${digest}`;
}

/**
 * Validates an unknown value as a fixture record.
 *
 * @param raw - The parsed JSON fixture.
 * @returns The validated fixture record.
 * @throws {EvalRunError} `EVALRUN_FIXTURE` on malformed fixtures.
 */
export function parseFixtureRecord(raw: unknown): FixtureRecord {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new EvalRunError("EVALRUN_FIXTURE", "fixture must be a JSON object");
  }
  const record = raw as Record<string, unknown>;
  const prompt = record.prompt;
  if (typeof prompt !== "string" || prompt.length > MAX_PROMPT_LENGTH) {
    throw new EvalRunError(
      "EVALRUN_FIXTURE",
      "fixture prompt must be a string within the size limit",
    );
  }
  const text = record.text;
  if (typeof text !== "string") {
    throw new EvalRunError("EVALRUN_FIXTURE", "fixture text must be a string");
  }
  const costUsd = record.costUsd;
  if (typeof costUsd !== "number" || !Number.isFinite(costUsd) || costUsd < 0) {
    throw new EvalRunError("EVALRUN_FIXTURE", "fixture costUsd must be a non-negative number");
  }
  const latencyMs = record.latencyMs;
  if (typeof latencyMs !== "number" || !Number.isFinite(latencyMs) || latencyMs < 0) {
    throw new EvalRunError("EVALRUN_FIXTURE", "fixture latencyMs must be a non-negative number");
  }
  const rawScope = record.scope;
  if (rawScope !== undefined && rawScope !== COMPLETION_SCOPE && rawScope !== JUDGE_SCOPE) {
    throw new EvalRunError("EVALRUN_FIXTURE", 'fixture scope must be "completion" or "judge"');
  }
  const scope: FixtureScope = rawScope === JUDGE_SCOPE ? JUDGE_SCOPE : COMPLETION_SCOPE;
  return { prompt, scope, text, costUsd, latencyMs };
}

/**
 * Creates a provider that answers exclusively from recorded fixtures.
 *
 * @param records - The recorded fixtures (any scope).
 * @returns A replay-only provider.
 * @throws {EvalRunError} `EVALRUN_FIXTURE` on duplicate fixtures or a store
 *   above the entry cap.
 */
export function createReplayProvider(records: readonly FixtureRecord[]): Provider {
  if (records.length > MAX_FIXTURES) {
    throw new EvalRunError("EVALRUN_FIXTURE", "too many fixtures");
  }
  const store = new Map<string, Completion>();
  for (const record of records) {
    const scope = record.scope ?? COMPLETION_SCOPE;
    const key = fixtureKey(scope, record.prompt);
    if (store.has(key)) {
      throw new EvalRunError("EVALRUN_FIXTURE", "duplicate fixture");
    }
    store.set(key, {
      text: record.text,
      costUsd: record.costUsd,
      latencyMs: record.latencyMs,
    });
  }
  return {
    async complete(prompt: string, scope: FixtureScope = COMPLETION_SCOPE) {
      const key = fixtureKey(scope, prompt);
      const hit = store.get(key);
      if (hit === undefined) {
        throw new EvalRunError(
          "EVALRUN_FIXTURE_MISSING",
          `No recorded fixture for scope "${scope}" (key ${key})`,
        );
      }
      return { text: hit.text, costUsd: hit.costUsd, latencyMs: hit.latencyMs };
    },
  };
}

/**
 * Wraps an upstream provider and records every completion through `sink`.
 *
 * @param upstream - The provider to wrap.
 * @param sink - Callback receiving each recorded fixture.
 * @returns A recording provider.
 */
export function createRecordingProvider(
  upstream: Provider,
  sink: (record: FixtureRecord) => void,
): Provider {
  return {
    async complete(prompt: string, scope: FixtureScope = COMPLETION_SCOPE) {
      const completion = await upstream.complete(prompt, scope);
      sink({ prompt, scope, ...completion });
      return completion;
    },
  };
}
