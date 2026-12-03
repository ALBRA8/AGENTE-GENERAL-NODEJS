#!/usr/bin/env node
// Wrapper del binario `albra-node`: lanza la CLI TypeScript con type stripping.
// Funciona en Node >= 22.5 (con --experimental-strip-types) y en Node >= 23.6
// (donde el flag es inofensivo: el stripping ya viene activo por defecto).
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const cliEntry = path.join(here, "..", "src", "albra_seed", "cli", "cli.ts");

const child = spawn(
  process.execPath,
  ["--experimental-strip-types", cliEntry, ...process.argv.slice(2)],
  { stdio: "inherit", env: process.env },
);

child.on("exit", (code) => process.exit(code ?? 1));
