import { describe, expect, it } from "vitest";
import { EvalRunError } from "../src/errors.js";
import { parseScalar, parseYaml } from "../src/yaml.js";

describe("parseYaml", () => {
  it("parses an eval dataset with cases, variables and assertions", () => {
    const doc = parseYaml(
      [
        "threshold: 0.75",
        "variables:",
        "  tone: formal",
        "cases:",
        "  - id: greeting",
        `    prompt: "Greet \${name} in a \${tone} way."`,
        "    variables:",
        "      name: Ada",
        "    assertions:",
        "      - type: contains",
        '        expected: "Hello"',
        "      - type: max-length",
        "        value: 100",
      ].join("\n"),
    );
    expect(doc).toEqual({
      threshold: 0.75,
      variables: { tone: "formal" },
      cases: [
        {
          id: "greeting",
          prompt: `Greet \${name} in a \${tone} way.`,
          variables: { name: "Ada" },
          assertions: [
            { type: "contains", expected: "Hello" },
            { type: "max-length", value: 100 },
          ],
        },
      ],
    });
  });

  it("parses scalars", () => {
    const doc = parseYaml(
      [
        "int: 42",
        "negative: -7",
        "float: -2.5",
        "yes: true",
        "no: false",
        "nothing: null",
        "tilde: ~",
        "empty:",
        'quoted: "line # not a comment \\"esc\\""',
        "single: 'it''s fine'",
        "plain: hello world",
      ].join("\n"),
    );
    expect(doc).toEqual({
      int: 42,
      negative: -7,
      float: -2.5,
      yes: true,
      no: false,
      nothing: null,
      tilde: null,
      empty: null,
      quoted: 'line # not a comment "esc"',
      single: "it's fine",
      plain: "hello world",
    });
  });

  it("ignores comments", () => {
    const doc = parseYaml(
      ["# leading comment", "key: value # trailing comment", "# tail"].join("\n"),
    );
    expect(doc).toEqual({ key: "value" });
  });

  it("parses sequences and nested block items", () => {
    const doc = parseYaml(
      ["list:", "  - one", '  - "two"', "  - 3", "blocks:", "  -", "    key: value", "  -"].join(
        "\n",
      ),
    );
    expect(doc).toEqual({
      list: ["one", "two", 3],
      blocks: [{ key: "value" }, null],
    });
  });

  it("returns null for empty documents", () => {
    expect(parseYaml("")).toBeNull();
    expect(parseYaml("# only a comment\n")).toBeNull();
  });

  it("parses a single scalar document", () => {
    expect(parseYaml("just a scalar")).toBe("just a scalar");
  });

  it("rejects tabs in indentation", () => {
    expect(() => parseYaml("a:\n\tb: 1")).toThrow(EvalRunError);
  });

  it("rejects unexpected indentation", () => {
    expect(() => parseYaml("a: 1\n  b: 2")).toThrow(EvalRunError);
    expect(() => parseYaml("list:\n  - a\n    b: 1")).toThrow(EvalRunError);
  });

  it("rejects trailing content", () => {
    expect(() => parseYaml("- a\nb: 1")).toThrow(EvalRunError);
  });

  it("rejects unterminated quotes", () => {
    expect(() => parseYaml('a: "unterminated')).toThrow(EvalRunError);
    expect(() => parseYaml("a: 'unterminated")).toThrow(EvalRunError);
  });

  it("rejects invalid double-quoted scalars", () => {
    expect(() => parseYaml('a: "bad \\q escape"')).toThrow(EvalRunError);
  });

  it("rejects documents nested beyond the depth limit", () => {
    const parts: string[] = [];
    for (let i = 0; i < 40; i += 1) parts.push(`${" ".repeat(i)}key${i}:`);
    parts.push(`${" ".repeat(40)}leaf: 1`);
    expect(() => parseYaml(parts.join("\n"))).toThrow(EvalRunError);
  });

  it("rejects inputs above the size limit", () => {
    expect(() => parseYaml(`a: ${"x".repeat(1_000_001)}`)).toThrow(EvalRunError);
  });

  it("rejects non key-value lines in mappings", () => {
    expect(() => parseYaml("a: 1\nstray")).toThrow(EvalRunError);
  });
});

describe("parseScalar", () => {
  it("parses quoted and plain scalars", () => {
    expect(parseScalar('"x"')).toBe("x");
    expect(parseScalar("'x'")).toBe("x");
    expect(parseScalar("3")).toBe(3);
    expect(parseScalar("true")).toBe(true);
    expect(parseScalar("false")).toBe(false);
    expect(parseScalar("null")).toBeNull();
    expect(parseScalar("")).toBeNull();
    expect(parseScalar("plain text")).toBe("plain text");
  });
});
