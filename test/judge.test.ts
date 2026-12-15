import { describe, expect, it } from "vitest";
import { EvalRunError } from "../src/errors.js";
import {
  buildJudgePrompt,
  createJudge,
  JUDGE_SCOPE,
  MAX_VERDICT_LENGTH,
  parseJudgeVerdict,
} from "../src/judge.js";
import type { Provider } from "../src/provider.js";

function fakeProvider(text: string): Provider {
  return {
    async complete() {
      return { text, costUsd: 0.0002, latencyMs: 60 };
    },
  };
}

describe("buildJudgePrompt", () => {
  it("includes the rubric, the output and the reply format", () => {
    const prompt = buildJudgePrompt("it rains", "mention rain");
    expect(prompt).toContain("Rubric: mention rain");
    expect(prompt).toContain("Output: it rains");
    expect(prompt).toContain('{"pass": true, "reason": "why"}');
  });
});

describe("parseJudgeVerdict", () => {
  it("parses a plain JSON verdict", () => {
    expect(parseJudgeVerdict('{"pass": true, "reason": "ok"}')).toEqual({
      pass: true,
      reason: "ok",
    });
  });

  it("extracts a verdict embedded in prose", () => {
    const verdict = parseJudgeVerdict(
      'Sure! Here is my verdict: {"pass": false, "reason": "too vague"} hope that helps',
    );
    expect(verdict.pass).toBe(false);
    expect(verdict.reason).toBe("too vague");
  });

  it("rejects malformed verdicts", () => {
    for (const text of [
      "no json here",
      '{"pass": "yes", "reason": "ok"}',
      '{"pass": true}',
      "[]",
      "x".repeat(MAX_VERDICT_LENGTH + 1),
    ]) {
      expect(() => parseJudgeVerdict(text)).toThrow(EvalRunError);
    }
  });
});

describe("createJudge", () => {
  it("asks the provider in the judge scope and parses the verdict", async () => {
    let seenScope: string | undefined;
    let seenPrompt = "";
    const provider: Provider = {
      async complete(prompt, scope) {
        seenPrompt = prompt;
        seenScope = scope;
        return {
          text: '{"pass": true, "reason": "good"}',
          costUsd: 0,
          latencyMs: 0,
        };
      },
    };
    const verdict = await createJudge(provider).verdict("it rains", "mention rain");
    expect(verdict.pass).toBe(true);
    expect(verdict.reason).toBe("good");
    expect(seenScope).toBe(JUDGE_SCOPE);
    expect(seenPrompt).toBe(buildJudgePrompt("it rains", "mention rain"));
  });

  it("surfaces invalid judge replies", async () => {
    const judge = createJudge(fakeProvider("not json"));
    await expect(judge.verdict("output", "rubric")).rejects.toThrow(EvalRunError);
  });
});
