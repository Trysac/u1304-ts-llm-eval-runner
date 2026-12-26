#!/usr/bin/env node
import { runCli } from "./cli.js";

// Executable entry point installed by the `bin` field of package.json.
void runCli(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error(error);
    process.exitCode = 2;
  },
);
