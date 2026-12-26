import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defaultCliDeps, runCli } from "../src/cli.js";
import { createFillingProvider, createOpenAiProvider, MAX_REPLY_BYTES } from "../src/openai.js";

// A reply of the chat completions API, with the fields its reference documents.
const REPLY = JSON.parse(
  readFileSync(new URL("./fixtures/chat-completion.json", import.meta.url), "utf8"),
);

interface Seen {
  url: string | undefined;
  authorization: string | undefined;
  body: { model: string; messages: { role: string; content: string }[] };
}

let server: Server;
let base = "";
let dir = "";
let seen: Seen[] = [];
let answer: (request: IncomingMessage, response: ServerResponse) => void;

const json = (response: ServerResponse, value: unknown, status = 200): void => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(value));
};

beforeEach(async () => {
  seen = [];
  answer = (_request, response) => json(response, REPLY);
  server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => {
      body += String(chunk);
    });
    request.on("end", () => {
      seen.push({
        url: request.url,
        authorization: request.headers.authorization,
        body: JSON.parse(body),
      });
      answer(request, response);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  dir = mkdtempSync(join(tmpdir(), "evalrun-"));
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  rmSync(dir, { recursive: true, force: true });
});

describe("createOpenAiProvider", () => {
  it("sends the prompt and reads the text, the cost and the latency", async () => {
    const provider = createOpenAiProvider({
      baseUrl: `${base}/`,
      model: "some-model",
      apiKey: "test-key",
      inputPrice: 2,
      outputPrice: 10,
    });
    const completion = await provider.complete("Greet Ada.");
    expect(completion.text).toBe("Hello, Ada.");
    expect(completion.costUsd).toBeCloseTo((19 * 2 + 10 * 10) / 1_000_000, 12);
    expect(completion.latencyMs).toBeGreaterThanOrEqual(0);
    expect(seen).toEqual([
      {
        url: "/v1/chat/completions",
        authorization: "Bearer test-key",
        body: { model: "some-model", messages: [{ role: "user", content: "Greet Ada." }] },
      },
    ]);
  });

  it("works without a key, prices or usage", async () => {
    answer = (_request, response) => json(response, { choices: [{ message: { content: "ok" } }] });
    const completion = await createOpenAiProvider({ baseUrl: base, model: "m" }).complete("x");
    expect(completion).toMatchObject({ text: "ok", costUsd: 0 });
    expect(seen[0]?.authorization).toBeUndefined();
  });

  it.each([
    ["a status", (r: ServerResponse) => json(r, { error: "SECRET" }, 401), "status 401"],
    ["a redirect", (r: ServerResponse) => r.writeHead(302, { location: "/x" }).end(), "reached"],
    ["no JSON", (r: ServerResponse) => r.end("SECRET"), "not valid JSON"],
    ["null", (r: ServerResponse) => r.end("null"), "no text"],
    ["no text", (r: ServerResponse) => json(r, { choices: [] }), "no text"],
    ["too much", (r: ServerResponse) => r.end("x".repeat(MAX_REPLY_BYTES + 1)), "size limit"],
    ["silence", () => undefined, "in time"],
  ])("fails with a code and without the reply on %s", async (_name, reply, message) => {
    answer = (_request, response) => void reply(response);
    const provider = createOpenAiProvider({
      baseUrl: base,
      model: "m",
      apiKey: "test-key",
      timeoutMs: 1_500,
    });
    const error = await provider.complete("x").catch((e: unknown) => e as Error);
    expect(error).toMatchObject({ code: "EVALRUN_PROVIDER" });
    expect((error as Error).message).toContain(message);
    expect((error as Error).message).not.toMatch(/SECRET|test-key/);
  });

  it("refuses addresses it cannot use and a key in the clear", () => {
    const create = (baseUrl: string, apiKey = "") => {
      createOpenAiProvider({ baseUrl, model: "m", apiKey });
    };
    expect(() => create("not a url")).toThrow("not valid");
    expect(() => create("ftp://example.com")).toThrow("https://");
    expect(() => create("http://example.com/v1", "test-key")).toThrow("API key");
    expect(() => create("http://example.com/v1")).not.toThrow();
    expect(() => create("https://example.com/v1", "test-key")).not.toThrow();
  });
});

describe("createFillingProvider", () => {
  it("asks once for simultaneous calls with the same prompt", async () => {
    let calls = 0;
    const upstream = {
      complete: async () => {
        calls += 1;
        return { text: "a", costUsd: 0, latencyMs: 1 };
      },
    };
    const saved: string[] = [];
    const provider = createFillingProvider([], upstream, async (key) => {
      saved.push(key);
    });
    await Promise.all([provider.complete("p"), provider.complete("p"), provider.complete("q")]);
    expect(calls).toBe(2);
    expect(saved).toHaveLength(2);
  });
});

describe("evalrun run --record", () => {
  const run = (args: string[], env: Record<string, string>, logs: string[] = []) =>
    runCli(["run", join(dir, "dataset.yaml"), ...args], {
      ...defaultCliDeps,
      env,
      log: (message) => {
        logs.push(message);
      },
    });

  beforeEach(() => {
    writeFileSync(
      join(dir, "dataset.yaml"),
      [
        "cases:",
        "  - id: one",
        "    prompt: 'Greet Ada.'",
        "    assertions:",
        "      - type: equals",
        "        expected: 'Hello, Ada.'",
        "  - id: two",
        "    prompt: 'Greet Ada again.'",
        "    assertions:",
        "      - type: contains",
        "        expected: 'Ada'",
        "",
      ].join("\n"),
    );
  });

  it("records the missing answers and replays them without the server", async () => {
    const fixtures = join(dir, "new", "fixtures");
    const env = { EVALRUN_BASE_URL: base, EVALRUN_API_KEY: "test-key" };
    const args = ["--record", fixtures, "--model", "m", "--input-price", "2"];
    expect(await run(args, env)).toBe(0);
    expect(seen).toHaveLength(2);
    expect(await run(args, env)).toBe(0);
    expect(seen).toHaveLength(2);

    const files = readdirSync(fixtures);
    expect(files).toHaveLength(2);
    for (const file of files) {
      expect(readFileSync(join(fixtures, file), "utf8")).not.toContain("test-key");
    }
    server.closeAllConnections();
    expect(await run(["--replay", fixtures], {})).toBe(0);
    expect(seen).toHaveLength(2);
  });

  it("keeps what it recorded when the server fails later", async () => {
    answer = (_request, response) =>
      seen.length === 1 ? json(response, REPLY) : json(response, {}, 500);
    const fixtures = join(dir, "partial");
    const logs: string[] = [];
    const code = await run(
      ["--record", fixtures, "--model", "m"],
      { EVALRUN_BASE_URL: base },
      logs,
    );
    expect(code).toBe(2);
    expect(logs.join("\n")).toContain("status 500");
    expect(readdirSync(fixtures)).toHaveLength(1);
  });

  it.each([
    [["--record", "f"], "--model"],
    [["--record", "f", "--model", "m"], "EVALRUN_BASE_URL"],
    [["--record", "f", "--replay", "f", "--model", "m"], "--replay"],
    [["--record", "f", "--model", "m", "--input-price", "-1"], "--input-price"],
    [[], "--replay"],
  ])("explains what is missing in %j", async (args, message) => {
    const logs: string[] = [];
    expect(await run(args, {}, logs)).toBe(2);
    expect(logs.join("\n")).toContain(message);
    expect(seen).toHaveLength(0);
  });
});
