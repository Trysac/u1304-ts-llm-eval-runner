import { EvalRunError } from "./errors.js";
import type { Provider } from "./provider.js";
import { JUDGE_SCOPE } from "./provider.js";

export { JUDGE_SCOPE };

export interface JudgeVerdict {
  pass: boolean;
  reason: string;
}

export interface Judge {
  verdict(output: string, rubric: string): Promise<JudgeVerdict>;
}

/** Maximum judge reply length in characters. */
export const MAX_VERDICT_LENGTH = 100_000;

/**
 * Builds the deterministic judge prompt for one output and rubric.
 *
 * @param output - The model output under judgement.
 * @param rubric - The rubric the output must satisfy.
 * @returns The judge prompt; its hash is the fixture key for judge replies.
 */
export function buildJudgePrompt(output: string, rubric: string): string {
  return [
    "You are an evaluation judge for a language model.",
    'Compare the model output against the rubric and reply with exactly one JSON object of the form {"pass": true, "reason": "why"}.',
    `Rubric: ${rubric}`,
    `Output: ${output}`,
  ].join("\n");
}

/**
 * Parses a judge reply into a verdict.
 *
 * @param text - The raw judge reply.
 * @returns The verdict with a boolean pass and a string reason.
 * @throws {EvalRunError} `EVALRUN_JUDGE` on malformed or oversized replies.
 */
export function parseJudgeVerdict(text: string): JudgeVerdict {
  if (text.length > MAX_VERDICT_LENGTH) {
    throw new EvalRunError("EVALRUN_JUDGE", "judge verdict exceeds the size limit");
  }
  const trimmed = text.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  const candidate = start >= 0 && end > start ? trimmed.slice(start, end + 1) : trimmed;
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    throw new EvalRunError("EVALRUN_JUDGE", "judge verdict is not valid JSON");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new EvalRunError("EVALRUN_JUDGE", "judge verdict must be a JSON object");
  }
  const record = parsed as Record<string, unknown>;
  const pass = record.pass;
  const reason = record.reason;
  if (typeof pass !== "boolean" || typeof reason !== "string") {
    throw new EvalRunError(
      "EVALRUN_JUDGE",
      'judge verdict requires boolean "pass" and string "reason"',
    );
  }
  return { pass, reason };
}

/**
 * Creates an LLM judge backed by a provider (replayed from recorded judge
 * fixtures in tests and offline runs).
 *
 * @param provider - The provider used for judge calls (scope `judge`).
 * @returns The judge.
 */
export function createJudge(provider: Provider): Judge {
  return {
    async verdict(output: string, rubric: string) {
      const completion = await provider.complete(buildJudgePrompt(output, rubric), JUDGE_SCOPE);
      return parseJudgeVerdict(completion.text);
    },
  };
}
