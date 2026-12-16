import { Buffer } from "node:buffer";
import { EvalRunError } from "./errors.js";

/** Maximum accepted YAML input size in bytes. */
export const MAX_YAML_BYTES = 1_000_000;
/** Maximum nesting depth accepted by the parser. */
export const MAX_YAML_DEPTH = 32;

interface SrcLine {
  indent: number;
  text: string;
  number: number;
}

function stripComment(line: string): string {
  let single = false;
  let double = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i] ?? "";
    if (char === "'" && !double) single = !single;
    else if (char === '"' && !single) double = !double;
    else if (char === "#" && !single && !double) {
      if (i === 0 || line[i - 1] === " ") return line.slice(0, i);
    }
  }
  return line;
}

function isKeyLine(text: string): boolean {
  return /^[^\s:]+:(\s|$)/.test(text);
}

/**
 * Parses one YAML scalar: quoted strings, numbers, booleans and null.
 *
 * @param raw - The raw scalar text.
 * @returns The parsed JavaScript value.
 * @throws {EvalRunError} `EVALRUN_YAML` on unterminated or invalid scalars.
 */
export function parseScalar(raw: string): unknown {
  const s = raw.trim();
  if (s === "" || s === "~" || s === "null") return null;
  if (s.startsWith('"')) {
    if (s.length < 2 || !s.endsWith('"')) {
      throw new EvalRunError("EVALRUN_YAML", "Unterminated double-quoted scalar");
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(s);
    } catch {
      throw new EvalRunError("EVALRUN_YAML", "Invalid double-quoted scalar");
    }
    return parsed;
  }
  if (s.startsWith("'")) {
    if (s.length < 2 || !s.endsWith("'")) {
      throw new EvalRunError("EVALRUN_YAML", "Unterminated single-quoted scalar");
    }
    return s.slice(1, -1).replaceAll("''", "'");
  }
  if (/^-?\d+$/.test(s)) return Number.parseInt(s, 10);
  if (/^-?\d+\.\d+$/.test(s)) return Number.parseFloat(s);
  if (s === "true") return true;
  if (s === "false") return false;
  return s;
}

function parseBlock(
  lines: SrcLine[],
  index: number,
  _indent: number,
  depth: number,
): [unknown, number] {
  if (depth > MAX_YAML_DEPTH) {
    throw new EvalRunError("EVALRUN_YAML", "YAML document is nested too deeply");
  }
  const line = lines[index];
  if (line === undefined) {
    throw new EvalRunError("EVALRUN_YAML", "Unexpected end of YAML document");
  }
  const content = line.text.slice(line.indent);
  if (content === "-" || content.startsWith("- ")) {
    return parseSequence(lines, index, line.indent, depth);
  }
  if (isKeyLine(content)) {
    return parseMapping(lines, index, line.indent, depth);
  }
  if (lines.length - index === 1) return [parseScalar(content), index + 1];
  throw new EvalRunError("EVALRUN_YAML", `Unexpected content at line ${line.number}`);
}

function parseSequence(
  lines: SrcLine[],
  index: number,
  indent: number,
  depth: number,
): [unknown[], number] {
  const items: unknown[] = [];
  let i = index;
  while (i < lines.length) {
    const line = lines[i];
    if (line === undefined) break;
    if (line.indent < indent) break;
    if (line.indent > indent) {
      throw new EvalRunError("EVALRUN_YAML", `Unexpected indentation at line ${line.number}`);
    }
    const content = line.text.slice(indent);
    if (content !== "-" && !content.startsWith("- ")) break;
    const rest = content === "-" ? "" : content.slice(2).trim();
    if (rest === "") {
      const next = lines[i + 1];
      if (next !== undefined && next.indent > indent) {
        const [value, ni] = parseBlock(lines, i + 1, next.indent, depth + 1);
        items.push(value);
        i = ni;
      } else {
        items.push(null);
        i += 1;
      }
    } else if (isKeyLine(rest)) {
      const itemIndent = indent + 2;
      lines[i] = {
        indent: itemIndent,
        text: `${" ".repeat(itemIndent)}${rest}`,
        number: line.number,
      };
      const [value, ni] = parseBlock(lines, i, itemIndent, depth + 1);
      items.push(value);
      i = ni;
    } else {
      items.push(parseScalar(rest));
      i += 1;
    }
  }
  return [items, i];
}

function parseMapping(
  lines: SrcLine[],
  index: number,
  indent: number,
  depth: number,
): [Record<string, unknown>, number] {
  const result: Record<string, unknown> = {};
  let i = index;
  while (i < lines.length) {
    const line = lines[i];
    if (line === undefined) break;
    if (line.indent < indent) break;
    if (line.indent > indent) {
      throw new EvalRunError("EVALRUN_YAML", `Unexpected indentation at line ${line.number}`);
    }
    const content = line.text.slice(line.indent);
    const match = /^([^\s:]+):\s*(.*)$/.exec(content);
    if (match === null) {
      throw new EvalRunError("EVALRUN_YAML", `Expected "key: value" at line ${line.number}`);
    }
    const key = parseScalar(match[1] ?? "");
    if (typeof key !== "string") {
      throw new EvalRunError("EVALRUN_YAML", `Mapping key must be a string at line ${line.number}`);
    }
    const rest = (match[2] ?? "").trim();
    if (rest === "") {
      const next = lines[i + 1];
      if (next !== undefined && next.indent > indent) {
        const [value, ni] = parseBlock(lines, i + 1, next.indent, depth + 1);
        result[key] = value;
        i = ni;
      } else {
        result[key] = null;
        i += 1;
      }
    } else {
      result[key] = parseScalar(rest);
      i += 1;
    }
  }
  return [result, i];
}

/**
 * Parses a block-style YAML subset: mappings, sequences, quoted and plain
 * scalars, and comments. Flow style, anchors and multi-line scalars are not
 * supported.
 *
 * @param input - The raw YAML text.
 * @returns The parsed document (a mapping, a sequence, a scalar or null).
 * @throws {EvalRunError} `EVALRUN_YAML` on malformed or oversized input.
 */
export function parseYaml(input: string): unknown {
  if (Buffer.byteLength(input, "utf8") > MAX_YAML_BYTES) {
    throw new EvalRunError("EVALRUN_YAML", "YAML input exceeds the maximum size");
  }
  const lines: SrcLine[] = [];
  const raw = input.split(/\r?\n/);
  for (let index = 0; index < raw.length; index += 1) {
    const rawLine = raw[index] ?? "";
    const stripped = stripComment(rawLine);
    if (stripped.trim() === "") continue;
    if (/^[\t ]*\t/.test(stripped)) {
      throw new EvalRunError("EVALRUN_YAML", `Tab in indentation at line ${index + 1}`);
    }
    const indent = stripped.length - stripped.trimStart().length;
    lines.push({ indent, text: stripped.trimEnd(), number: index + 1 });
  }
  if (lines.length === 0) return null;
  const first = lines[0];
  if (first === undefined) return null;
  const [value, next] = parseBlock(lines, 0, first.indent, 0);
  if (next !== lines.length) {
    throw new EvalRunError(
      "EVALRUN_YAML",
      `Unexpected content at line ${lines[next]?.number ?? 0}`,
    );
  }
  return value;
}
