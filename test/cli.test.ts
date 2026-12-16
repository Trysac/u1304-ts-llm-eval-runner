import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../src/cli.js";
import { runCli } from "../src/cli.js";
import { EvalRunError } from "../src/errors.js";

const fixturesUrl = new URL("./fixtures/", import.meta.url);

function baseFiles(): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of ["dataset.yaml", "dataset-b.yaml", "judge.yaml"]) {
    files[name] = readFileSync(new URL(name, fixturesUrl), "utf8");
  }
  for (const name of readdirSync(new URL("./replay/", fixturesUrl))) {
    files[`fixtures/${name}`] = readFileSync(new URL(`./replay/${name}`, fixturesUrl), "utf8");
  }
  return files;
}

function memDeps(files: Record<string, string>, logs: string[] = []): CliDeps {
  return {
    readFile: async (path) => {
      if (!(path in files)) {
        throw new EvalRunError("EVALRUN_IO", `no such file: ${path}`);
      }
      return files[path] ?? "";
    },
    readdir: async (path) => {
      const prefix = `${path}/`;
      const names = Object.keys(files)
        .filter((key) => key.startsWith(prefix))
        .map((key) => key.slice(prefix.length));
      if (names.length === 0) throw new Error("no such directory");
      return names;
    },
    writeFile: async (path, content) => {
      files[path] = content;
    },
    log: (message) => {
      logs.push(message);
    },
  };
}

describe("runCli", () => {
  it("runs a dataset from recorded fixtures and exits 0", async () => {
    const logs: string[] = [];
    const code = await runCli(
      ["run", "dataset.yaml", "--replay", "fixtures"],
      memDeps(baseFiles(), logs),
    );
    expect(code).toBe(0);
    expect(logs[0]).toContain("Pass rate: 100.0% (3/3)");
  });

  it("writes an HTML report when --report is given", async () => {
    const files = baseFiles();
    const code = await runCli(
      ["run", "dataset.yaml", "--replay", "fixtures", "--report", "report.html"],
      memDeps(files),
    );
    expect(code).toBe(0);
    expect(files["report.html"]).toContain("<!DOCTYPE html>");
    expect(files["report.html"]).toContain("greeting");
  });

  it("exits 1 when the pass rate falls below the threshold", async () => {
    const logs: string[] = [];
    const code = await runCli(
      ["run", "dataset-b.yaml", "--replay", "fixtures"],
      memDeps(baseFiles(), logs),
    );
    expect(code).toBe(1);
    expect(logs[0]).toContain("50.0%");
  });

  it("honours --threshold overrides", async () => {
    const code = await runCli(
      ["run", "dataset-b.yaml", "--replay", "fixtures", "--threshold", "0.5"],
      memDeps(baseFiles()),
    );
    expect(code).toBe(0);
  });

  it("runs judge datasets from recorded judge verdicts", async () => {
    const code = await runCli(["run", "judge.yaml", "--replay", "fixtures"], memDeps(baseFiles()));
    expect(code).toBe(0);
  });

  it("reports usage errors with exit code 2", async () => {
    const deps = memDeps(baseFiles());
    expect(await runCli(["run"], deps)).toBe(2);
    expect(await runCli(["run", "dataset.yaml"], deps)).toBe(2);
    expect(await runCli(["run", "dataset.yaml", "--replay"], deps)).toBe(2);
    expect(
      await runCli(["run", "dataset.yaml", "--replay", "fixtures", "--threshold", "2"], deps),
    ).toBe(2);
    expect(await runCli(["compare", "dataset.yaml"], deps)).toBe(2);
    expect(await runCli([], deps)).toBe(2);
  });

  it("prints the usage text for unknown commands", async () => {
    const logs: string[] = [];
    const code = await runCli(["nonsense"], memDeps(baseFiles(), logs));
    expect(code).toBe(2);
    expect(logs[0]).toContain("evalrun run");
    expect(logs[0]).toContain("evalrun compare a.yaml b.yaml");
  });

  it("reports IO and fixture errors with exit code 2", async () => {
    expect(
      await runCli(["run", "missing.yaml", "--replay", "fixtures"], memDeps(baseFiles())),
    ).toBe(2);
    expect(await runCli(["run", "dataset.yaml", "--replay", "nope"], memDeps(baseFiles()))).toBe(2);
    const broken = baseFiles();
    broken["fixtures/broken.json"] = "{oops";
    expect(await runCli(["run", "dataset.yaml", "--replay", "fixtures"], memDeps(broken))).toBe(2);
    const shaped = baseFiles();
    shaped["fixtures/shaped.json"] = '{"prompt": 1}';
    expect(await runCli(["run", "dataset.yaml", "--replay", "fixtures"], memDeps(shaped))).toBe(2);
    const invalid = baseFiles();
    invalid["bad.yaml"] = "cases: []";
    expect(await runCli(["run", "bad.yaml", "--replay", "fixtures"], memDeps(invalid))).toBe(2);
    const missingFixture = baseFiles();
    delete missingFixture["fixtures/greeting.json"];
    expect(
      await runCli(["run", "dataset.yaml", "--replay", "fixtures"], memDeps(missingFixture)),
    ).toBe(2);
  });

  it("compares two prompt versions and writes a delta report", async () => {
    const files = baseFiles();
    const logs: string[] = [];
    const code = await runCli(
      [
        "compare",
        "dataset.yaml",
        "dataset-b.yaml",
        "--replay",
        "fixtures",
        "--report",
        "compare.html",
      ],
      memDeps(files, logs),
    );
    expect(code).toBe(1);
    expect(logs[0]).toContain("Pass rate delta: -50.0%");
    expect(files["compare.html"]).toContain("Pass rate delta");
    expect(files["compare.html"]).toContain("-0.0002");
  });

  it("exits 0 when the compared version meets the threshold", async () => {
    const code = await runCli(
      ["compare", "dataset.yaml", "dataset.yaml", "--replay", "fixtures"],
      memDeps(baseFiles()),
    );
    expect(code).toBe(0);
  });
});

describe("bin entry point", () => {
  it("runs the CLI when executed as bin.js", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const originalArgv = process.argv;
    const originalExitCode = process.exitCode;
    process.argv = ["node", "/dist/bin.js", "nonsense"];
    try {
      await vi.resetModules();
      await import("../src/bin.js");
      await new Promise((resolve) => setImmediate(resolve));
      expect(process.exitCode).toBe(2);
    } finally {
      process.argv = originalArgv;
      process.exitCode = originalExitCode;
      log.mockRestore();
      await vi.resetModules();
    }
  });
});
