# Security practices

The threat model below covers the package and its users. The disclosure policy is in [../SECURITY.md](../SECURITY.md).

## Threat model

### Defended

- With `--replay` the CLI answers only from recorded fixtures and throws `EVALRUN_FIXTURE_MISSING` when no record matches. It contacts a server only with `--record`, and only the one in `EVALRUN_BASE_URL`.
- The API key comes from `EVALRUN_API_KEY`, never from an argument. It is sent only over `https://` or to the same machine, redirects are refused, and it is never written to fixtures, reports or messages.
- A reply of the server is limited to 8,000,000 bytes and 120 seconds. Error messages carry its status, not its text.
- Fixtures are keyed by scope plus sha256 of the scope and exact prompt joined by a newline. Duplicate fixtures and stores above 10,000 records are rejected.
- Input validation rejects malformed datasets, fixtures, assertions and variables with `EvalRunError` codes instead of continuing with partial data.
- HTML reports escape `&`, `<`, `>`, `"` and `'` before writing case ids and failed assertion types into the document. Model output is not included in the report.
- Judge replies are size-limited and parsed as a JSON object with a boolean `pass` and a string `reason`; the reason shown in assertion details is truncated to 200 characters.
- Error messages truncate user-controlled fragments: case ids and variable names are sliced to 50 characters, and assertion details are truncated at 200 characters.
- Library code contains no `eval`, dynamic `Function` construction or shell execution.

### Not defended

- The library does not sandbox a caller-supplied `Provider`. `createRecordingProvider` wraps an upstream provider and calls it; only `--replay` is offline.
- `regex` assertions compile and run JavaScript regular expressions without a timeout. A dataset author can cause expensive matching (ReDoS) with a pathological pattern and input.
- Fixtures are trusted local files. Their text is returned as model output and inserted into judge prompts; prompt injection against the judge is not prevented.
- There is no authentication, authorization, encryption, secret store or multi-user isolation. The tool operates on local files and process output.
- The YAML parser is a subset parser, not a full YAML implementation. Anchors and aliases are not supported, so alias-expansion attacks are outside the accepted input surface.
- The code does not isolate the process from the network at the OS level. It also does not prevent a caller from writing a custom provider that contacts a remote service.

## Limits

| Limit | Value |
|---|---|
| YAML input size | 1,000,000 bytes |
| YAML nesting depth | 32 |
| Cases per dataset | 10,000 |
| Assertions per case | 1,000 |
| Case id length | 200 characters |
| Prompt length | 100,000 characters |
| Model output length | 1,000,000 characters |
| JSON Schema depth | 32 |
| Fixtures per replay store | 10,000 |
| Provider and judge prompt length | 100,000 characters |
| Judge reply length | 100,000 characters |

## Secrets

- The only credential is `EVALRUN_API_KEY`, read from the environment. Datasets and fixtures are plain local files; do not place credentials in them.
- `--record` sends the prompts, and with a `judge` assertion the model output, to the configured server.
- Error messages do not include prompt or model output text. Judge reasons are truncated to 200 characters before being shown in assertion details.

## Dependencies

- The runtime dependency allow-list is empty.
- Development dependencies are limited to the toolchain listed in [STACK.md](STACK.md).

## Code

- No `eval`, dynamic `Function` construction or shelling out from library code.
- Inputs from callers are validated and rejected with explicit `EvalRunError` codes.
- Regex assertion patterns are compiled during dataset validation, so invalid patterns fail before a run starts.

## Publishing

- Publishing is prepared from a clean checkout after checks pass.
- The specification prepares package-registry publishing with metadata, build and dry run, but this repository does not upload a package. Only `dist/` is intended for the published tarball.
