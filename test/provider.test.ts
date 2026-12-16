import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { EvalRunError } from "../src/errors.js";
import type { Completion, FixtureRecord, Provider } from "../src/provider.js";
import {
  COMPLETION_SCOPE,
  createRecordingProvider,
  createReplayProvider,
  fixtureKey,
  JUDGE_SCOPE,
  MAX_FIXTURES,
  MAX_PROMPT_LENGTH,
  parseFixtureRecord,
} from "../src/provider.js";

const greeting: FixtureRecord = {
  prompt: "Say ok.",
  text: "ok",
  costUsd: 0.0001,
  latencyMs: 10,
};

function expectedKey(scope: string, prompt: string): string {
  const digest = createHash("sha256")
    .update(scope, "utf8")
    .update("\n", "utf8")
    .update(prompt, "utf8")
    .digest("hex");
  return `${scope}:${digest}`;
}

describe("fixtureKey", () => {
  it("is deterministic and scoped", () => {
    expect(fixtureKey(COMPLETION_SCOPE, "Say ok.")).toBe(expectedKey(COMPLETION_SCOPE, "Say ok."));
    expect(fixtureKey(JUDGE_SCOPE, "Say ok.")).toBe(expectedKey(JUDGE_SCOPE, "Say ok."));
    expect(fixtureKey(COMPLETION_SCOPE, "Say ok.")).not.toBe(
      fixtureKey(COMPLETION_SCOPE, "Say ok!"),
    );
  });

  it("rejects prompts above the size limit", () => {
    expect(() => fixtureKey(COMPLETION_SCOPE, "x".repeat(MAX_PROMPT_LENGTH + 1))).toThrow(
      EvalRunError,
    );
  });
});

describe("createReplayProvider", () => {
  it("replays recorded fixtures", async () => {
    const provider = createReplayProvider([greeting]);
    const completion = await provider.complete("Say ok.");
    expect(completion).toEqual({
      text: "ok",
      costUsd: 0.0001,
      latencyMs: 10,
    });
  });

  it("fails on a missing fixture", async () => {
    const provider = createReplayProvider([greeting]);
    const error = await provider.complete("unrecorded prompt").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EvalRunError);
    expect((error as EvalRunError).code).toBe("EVALRUN_FIXTURE_MISSING");
  });

  it("rejects duplicate fixtures", () => {
    expect(() => createReplayProvider([greeting, { ...greeting }])).toThrow(EvalRunError);
  });

  it("rejects fixture stores above the entry cap", () => {
    const many: FixtureRecord[] = Array.from({ length: MAX_FIXTURES + 1 }, (_, i) => ({
      prompt: `prompt ${i}`,
      text: "ok",
      costUsd: 0,
      latencyMs: 0,
    }));
    expect(() => createReplayProvider(many)).toThrow(EvalRunError);
  });
});

describe("parseFixtureRecord", () => {
  it("parses completion and judge fixtures", () => {
    const parsed = parseFixtureRecord({ ...greeting });
    expect(parsed.prompt).toBe("Say ok.");
    expect(parsed.scope).toBe(COMPLETION_SCOPE);
    expect(parsed.text).toBe("ok");
    const judge = parseFixtureRecord({
      scope: "judge",
      prompt: "judge prompt",
      text: "{}",
      costUsd: 0,
      latencyMs: 1,
    });
    expect(judge.scope).toBe("judge");
  });

  it("rejects malformed fixtures", () => {
    for (const raw of [
      null,
      "text",
      [],
      { prompt: 1, text: "t", costUsd: 0, latencyMs: 0 },
      { prompt: "p", text: 1, costUsd: 0, latencyMs: 0 },
      { prompt: "p", text: "t", costUsd: -1, latencyMs: 0 },
      { prompt: "p", text: "t", costUsd: 0, latencyMs: -1 },
      { prompt: "p", text: "t", costUsd: 0, latencyMs: 0, scope: "other" },
      {
        prompt: "x".repeat(MAX_PROMPT_LENGTH + 1),
        text: "t",
        costUsd: 0,
        latencyMs: 0,
      },
    ]) {
      expect(() => parseFixtureRecord(raw)).toThrow(EvalRunError);
    }
  });
});

describe("createRecordingProvider", () => {
  it("records completions from an upstream provider", async () => {
    const recorded: FixtureRecord[] = [];
    const upstream: Provider = {
      async complete() {
        const completion: Completion = {
          text: "ok",
          costUsd: 0.001,
          latencyMs: 5,
        };
        return completion;
      },
    };
    const provider = createRecordingProvider(upstream, (record) => {
      recorded.push(record);
    });
    const completion = await provider.complete("Say ok.", JUDGE_SCOPE);
    expect(completion.text).toBe("ok");
    expect(recorded[0]?.prompt).toBe("Say ok.");
    expect(recorded[0]?.scope).toBe("judge");
    expect(recorded[0]?.costUsd).toBe(0.001);
  });
});
