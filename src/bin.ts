#!/usr/bin/env node
import { runCli } from "./cli.js";

const entry = process.argv[1];
if (entry?.endsWith("bin.js")) {
  void runCli(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error(error);
      process.exitCode = 2;
    },
  );
}
