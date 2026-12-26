import { EvalRunError } from "./errors.js";
import type { Completion, FixtureRecord, FixtureScope, Provider } from "./provider.js";
import { COMPLETION_SCOPE, fixtureKey, MAX_FIXTURES } from "./provider.js";

/** Settings of a server that speaks the OpenAI chat completions API. */
export interface OpenAiOptions {
  /** Address up to the version, for example `https://api.openai.com/v1` or `http://localhost:11434/v1`. */
  baseUrl: string;
  model: string;
  /** Sent as a bearer token. Local servers usually need none. */
  apiKey?: string;
  /** USD per million prompt tokens. Without prices the cost is recorded as 0. */
  inputPrice?: number;
  /** USD per million completion tokens. */
  outputPrice?: number;
  /** Time limit of one call, in milliseconds. */
  timeoutMs?: number;
}

/** Largest reply accepted from the server, in bytes. */
export const MAX_REPLY_BYTES = 8_000_000;
/** Time limit of one call when none is given, in milliseconds. */
export const DEFAULT_TIMEOUT_MS = 120_000;

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function fail(message: string): EvalRunError {
  return new EvalRunError("EVALRUN_PROVIDER", message);
}

function endpoint(options: OpenAiOptions): URL {
  let url: URL;
  try {
    url = new URL(`${options.baseUrl.replace(/\/+$/, "")}/chat/completions`);
  } catch {
    throw fail("the base URL is not valid");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw fail("the base URL must start with https:// or http://");
  }
  if (url.protocol === "http:" && options.apiKey && !LOOPBACK.has(url.hostname)) {
    throw fail("an API key is only sent over https:// or to this machine");
  }
  return url;
}

async function readBody(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_REPLY_BYTES) throw fail("the reply exceeds the size limit");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function tokens(usage: unknown, name: string): number {
  const value = (usage as Record<string, unknown> | null | undefined)?.[name];
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * Creates a provider that calls a server with the OpenAI chat completions API.
 *
 * @param options - Address, model, key and prices.
 * @returns A live provider. It makes one attempt per prompt.
 * @throws {EvalRunError} `EVALRUN_PROVIDER` on an unusable address and, from
 *   `complete`, when the server cannot be reached or gives no text. Messages
 *   carry the HTTP status but never the key or the reply.
 */
export function createOpenAiProvider(options: OpenAiOptions): Provider {
  const url = endpoint(options);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.apiKey) headers.authorization = `Bearer ${options.apiKey}`;
  return {
    async complete(prompt: string): Promise<Completion> {
      const started = performance.now();
      let status: number;
      let text: string;
      try {
        const response = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model: options.model,
            messages: [{ role: "user", content: prompt }],
          }),
          redirect: "error",
          signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
        });
        status = response.status;
        text = await readBody(response);
      } catch (error) {
        if (error instanceof EvalRunError) throw error;
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        throw fail(timedOut ? "the server did not answer in time" : "the server cannot be reached");
      }
      const latencyMs = Math.round(performance.now() - started);
      if (status !== 200) throw fail(`the server answered with status ${status}`);
      let reply: { choices?: { message?: { content?: unknown } }[]; usage?: unknown } | null;
      try {
        reply = JSON.parse(text);
      } catch {
        throw fail("the reply is not valid JSON");
      }
      const content = reply?.choices?.[0]?.message?.content;
      if (typeof content !== "string") throw fail("the reply has no text");
      const costUsd =
        (tokens(reply?.usage, "prompt_tokens") * (options.inputPrice ?? 0) +
          tokens(reply?.usage, "completion_tokens") * (options.outputPrice ?? 0)) /
        1_000_000;
      return { text: content, costUsd, latencyMs };
    },
  };
}

/**
 * Answers from `records` and calls `upstream` only for the prompts that are
 * missing, so an interrupted recording continues where it stopped.
 *
 * @param records - The fixtures recorded before.
 * @param upstream - The live provider.
 * @param save - Stores one new fixture; the completion waits for it.
 * @returns A provider that never sends the same prompt twice.
 */
export function createFillingProvider(
  records: readonly FixtureRecord[],
  upstream: Provider,
  save: (key: string, record: FixtureRecord) => Promise<void>,
): Provider {
  const known = new Map<string, Promise<Completion>>();
  for (const { prompt, scope, text, costUsd, latencyMs } of records) {
    known.set(
      fixtureKey(scope ?? COMPLETION_SCOPE, prompt),
      Promise.resolve({ text, costUsd, latencyMs }),
    );
  }
  const record = async (key: string, prompt: string, scope: FixtureScope): Promise<Completion> => {
    const completion = await upstream.complete(prompt, scope);
    await save(key, { prompt, scope, ...completion });
    return completion;
  };
  return {
    async complete(prompt: string, scope: FixtureScope = COMPLETION_SCOPE): Promise<Completion> {
      const key = fixtureKey(scope, prompt);
      let completion = known.get(key);
      if (completion === undefined) {
        if (known.size >= MAX_FIXTURES) {
          throw new EvalRunError("EVALRUN_FIXTURE", "too many fixtures");
        }
        completion = record(key, prompt, scope);
        known.set(key, completion);
      }
      return { ...(await completion) };
    },
  };
}
