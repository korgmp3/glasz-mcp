#!/usr/bin/env node
// bin/glasz-mcp.js — CLI entry shim (tech.md §6.4).
// Committed as plain JS; imports only from dist/ so the install works without
// TypeScript on the user's machine. npx git-installs do not run build scripts.
import { serve } from '../dist/server.js';
import { loginStub } from '../dist/cli/login.js';

const subcommand = process.argv[2];

if (!subcommand || subcommand === 'serve') {
  serve().catch((error) => {
    process.stderr.write(`[glasz-mcp] fatal: ${error instanceof Error ? error.stack : String(error)}\n`);
    process.exit(1);
  });
} else if (subcommand === 'login') {
  // v1-core: prints "login not yet available" and exits non-zero.
  // v1.x S2: replace loginStub() with runDeviceFlow() here.
  loginStub();
} else {
  process.stderr.write(`[glasz-mcp] unknown subcommand: ${subcommand}\n`);
  process.exit(1);
}
